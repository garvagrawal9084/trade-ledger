import { router, Stack, usePreventRemove } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { DocumentHero } from "@/components/ui/document-hero";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import { SummaryCard, SummaryRow } from "@/components/ui/summary-card";
import type { MasterRecord } from "@/features/master-data/api";
import { suppliersApi } from "@/features/suppliers/api";
import { errorMessage } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney, formatSignedMoney, signedMoneyInput } from "@/utils/money";
import { cratePriceMinor, formatCrateBreakdown, formatDamageUnitLabel } from "@/utils/quantity";
import { BusinessDateField } from "./business-date-field";
import { currentBusinessDate, formatBusinessDate } from "./business-date";
import { CatalogPicker } from "./catalog-picker";
import {
  createPurchaseLine,
  createSupplierDraft,
  emptyPurchaseDraft,
  parsePurchaseDiscount,
  previewPurchaseLine,
  previewSupplierSubTotal,
  purchaseTotals,
  resolvePurchaseLineQuantity,
  supplierPurchaseTotals,
  validatePurchaseDraft,
  type PreviousCreditContext,
  type PurchaseDraft,
  type PurchaseLineDraft,
  type SupplierPurchaseDraft,
} from "./draft";
import { PurchaseLineEditor } from "./purchase-line-editor";
import { pricesForSupplier, readSupplierPrice, type SupplierPrice } from "./supplier-pricing-api";
import {
  createEditDraftFromPurchase,
  createPurchase,
  editPurchase,
  getCreditBalance,
  type PurchaseDetail,
} from "./purchase-api";

type Stage = "form" | "supplier" | "products" | "items" | "line" | "review" | "saved";
type CreditState = { version: string; balance: number | null; error: string | null };
const addIcon = { ios: "plus", android: "add", web: "add" } as const;
const removeIcon = { ios: "trash", android: "delete_outline", web: "delete_outline" } as const;

function confirmChange(title: string, message: string, action: string, onConfirm: () => void) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`${title}\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: action, style: "destructive", onPress: onConfirm },
  ]);
}

function discountLabel(line: PurchaseLineDraft) {
  const discount = parsePurchaseDiscount(line);
  if (!discount) return "Not configured";
  if (discount.type === "none") return "No discount";
  if (discount.type === "percentage") return `${discount.percentage}%`;
  return `${formatMoney(discount.amountMinor)} ${discount.type === "perUnit" ? "per unit" : "per line"}`;
}

type Props =
  | { mode?: "create"; initialPurchase?: undefined }
  | { mode: "edit"; initialPurchase: PurchaseDetail };

export function PurchaseInvoiceScreen({ mode = "create", initialPurchase }: Props = {}) {
  const isEdit = mode === "edit" && !!initialPurchase;
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const colors = usePalette();
  const [initialDate] = useState(() => (isEdit ? initialPurchase.businessDate : currentBusinessDate()));
  const [initialSnapshot] = useState<PurchaseDraft>(() =>
    isEdit ? createEditDraftFromPurchase(initialPurchase) : emptyPurchaseDraft(initialDate),
  );
  const [draft, setDraft] = useState<PurchaseDraft>(() =>
    isEdit ? createEditDraftFromPurchase(initialPurchase) : emptyPurchaseDraft(initialDate),
  );
  const [reason, setReason] = useState("");
  const [stage, setStage] = useState<Stage>("form");
  const [activeSupplierId, setActiveSupplierId] = useState<string | null>(() =>
    isEdit ? (initialPurchase.suppliers.find(s => s.supplierId)?.supplierId ?? null) : null,
  );
  const [activeProductId, setActiveProductId] = useState<string | null>(null);
  const previousCredits = useMemo<Record<string, PreviousCreditContext>>(() => {
    if (!isEdit) return {};
    const map: Record<string, PreviousCreditContext> = {};
    for (const supplier of initialPurchase.suppliers) {
      if (!supplier.supplierId) continue;
      map[supplier.supplierId] = {
        earnedMinor: supplier.creditEarnedMinor,
        appliedMinor: supplier.creditAppliedMinor,
        paidMinor: supplier.paidMinor,
      };
    }
    return map;
  }, [isEdit, initialPurchase]);
  const [productSelectionError, setProductSelectionError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [creditState, setCreditState] = useState<Record<string, CreditState>>({});
  const [balanceReload, setBalanceReload] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof createPurchase>> | null>(null);
  const lock = useRef(false);
  const [requestId] = useState(() => `purchase-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);
  const activeGroup = draft.suppliers.find(group => group.supplier.id === activeSupplierId);
  const pricedProducts = useMemo(() => pricesForSupplier(activeSupplierId ?? ""), [activeSupplierId]);
  const supplierKey = draft.suppliers.map(group => group.supplier.id).join(",");
  const creditVersion = String(balanceReload);
  const creditControllers = useRef(new Map<string, AbortController>());
  const fetchedCreditReload = useRef(new Map<string, number>());
  const lastBalanceReload = useRef(balanceReload);

  useEffect(() => {
    const controllers = creditControllers.current;
    const fetched = fetchedCreditReload.current;
    return () => {
      controllers.forEach(controller => controller.abort());
      controllers.clear();
      fetched.clear();
    };
  }, []);

  useEffect(() => {
    const controllers = creditControllers.current;
    const fetched = fetchedCreditReload.current;
    if (lastBalanceReload.current !== balanceReload) {
      controllers.forEach(controller => controller.abort());
      controllers.clear();
      fetched.clear();
      lastBalanceReload.current = balanceReload;
    }

    const supplierIds = supplierKey ? supplierKey.split(",") : [];
    const activeIds = new Set(supplierIds);
    for (const [id, controller] of controllers) {
      if (!activeIds.has(id)) {
        controller.abort();
        controllers.delete(id);
      }
    }
    for (const id of fetched.keys()) {
      if (!activeIds.has(id)) fetched.delete(id);
    }

    for (const supplierId of supplierIds) {
      if (fetched.get(supplierId) === balanceReload) continue;
      fetched.set(supplierId, balanceReload);
      const controller = new AbortController();
      controllers.set(supplierId, controller);
      getCreditBalance(supplierId, controller.signal).then(balance => {
        if (!controller.signal.aborted) {
          setCreditState(previous => ({ ...previous, [supplierId]: { version: creditVersion, balance, error: null } }));
        }
      }).catch(error => {
        if (!controller.signal.aborted) {
          setCreditState(previous => ({ ...previous, [supplierId]: { version: creditVersion, balance: null, error: errorMessage(error) } }));
        }
      }).finally(() => {
        if (controllers.get(supplierId) === controller) controllers.delete(supplierId);
      });
    }
  }, [supplierKey, balanceReload, creditVersion]);

  const validation = validatePurchaseDraft(draft);
  const balances: Record<string, number> = {};
  const groupTotals: Record<string, ReturnType<typeof supplierPurchaseTotals>> = {};
  const groupErrors: Record<string, string> = {};
  for (const group of draft.suppliers) {
    const id = group.supplier.id;
    const credit = creditState[id];
    if (!credit || credit.version !== creditVersion || credit.balance === null) continue;
    balances[id] = credit.balance;
    if (validation.suppliers[id].valid) {
      try { groupTotals[id] = supplierPurchaseTotals(group, credit.balance, previousCredits[id]); }
      catch (error) { groupErrors[id] = error instanceof Error ? error.message : "Invalid supplier totals."; }
    }
  }
  const balancesLoaded = draft.suppliers.every(group => balances[group.supplier.id] !== undefined);
  let totals: ReturnType<typeof purchaseTotals> | null = null;
  let totalsError: string | null = null;
  if (validation.valid && balancesLoaded) {
    try { totals = purchaseTotals(draft, balances, isEdit ? previousCredits : undefined); }
    catch (error) { totalsError = error instanceof Error ? error.message : "Invalid purchase totals."; }
  }
  const reasonError = isEdit && !reason.trim() ? "Enter a reason for editing this finalized invoice." : undefined;
  const activeCredit = activeSupplierId && creditState[activeSupplierId]?.version === creditVersion ? creditState[activeSupplierId] : null;
  const activePrevious = activeSupplierId ? previousCredits[activeSupplierId] : undefined;
  const activeValidation = activeSupplierId ? validation.suppliers[activeSupplierId] : undefined;
  const activeLineIndex = activeGroup?.lines.findIndex(line => line.productId === activeProductId) ?? -1;
  const activeLine = activeGroup?.lines[activeLineIndex];
  const incompleteProducts = activeGroup?.lines.filter(line => Object.keys(activeValidation?.lines[line.productId] ?? {}).length > 0).length ?? 0;
  const activeTotals = activeSupplierId ? groupTotals[activeSupplierId] : undefined;
  const activeSubTotal = activeGroup ? previewSupplierSubTotal(activeGroup) : null;
  const activeError = activeSupplierId ? groupErrors[activeSupplierId] : undefined;
  const productCount = draft.suppliers.reduce((sum, group) => sum + group.lines.length, 0);
  const dirty = isEdit
    ? JSON.stringify(draft) !== JSON.stringify(initialSnapshot) || reason.trim() !== ""
    : draft.businessDate !== initialDate || draft.invoiceNumber.trim() !== "" || draft.suppliers.length > 0;

  const disablePrevention = usePreventRemove(stage !== "saved" && (dirty || stage !== "form"), ({ repeat }) => {
    if (lock.current) return;
    if (stage !== "form") {
      setStage(stage === "line" || (stage === "products" && activeGroup?.lines.length) ? "items" : "form");
      return;
    }
    confirmChange(
      isEdit ? "Discard changes?" : "Discard purchase invoice?",
      isEdit ? "Your edits to this purchase invoice will not be saved." : "All unsaved supplier and product details will be lost.",
      "Discard",
      () => {
        setDraft(initialSnapshot);
        setReason("");
        repeat();
      },
    );
  });

  function selectSupplier(supplier: MasterRecord) {
    setDraft(previous => previous.suppliers.some(group => group.supplier.id === supplier.id) ? previous : {
      ...previous, suppliers: [...previous.suppliers, createSupplierDraft(supplier)],
    });
    setActiveSupplierId(supplier.id);
    setStage("form");
  }

  function updateSupplier(supplierId: string, update: (group: SupplierPurchaseDraft) => SupplierPurchaseDraft) {
    setDraft(previous => ({ ...previous, suppliers: previous.suppliers.map(group => group.supplier.id === supplierId ? update(group) : group) }));
  }

  function removeSupplier(group: SupplierPurchaseDraft) {
    const remove = () => {
      const remaining = draft.suppliers.filter(item => item.supplier.id !== group.supplier.id);
      setDraft(previous => ({ ...previous, suppliers: previous.suppliers.filter(item => item.supplier.id !== group.supplier.id) }));
      setCreditState(previous => {
        if (!(group.supplier.id in previous)) return previous;
        const next = { ...previous };
        delete next[group.supplier.id];
        return next;
      });
      setActiveSupplierId(remaining.at(-1)?.supplier.id ?? null);
    };
    if (group.lines.length) confirmChange("Remove supplier?", `All products entered for ${group.supplier.name} will be removed from this invoice.`, "Remove", remove);
    else remove();
  }

  function addProduct(product: SupplierPrice) {
    try {
      const price = readSupplierPrice(product);
      if (price.supplierId !== activeSupplierId) throw new Error("Supplier changed.");
      const line = createPurchaseLine(price);
      updateSupplier(price.supplierId, group => group.lines.some(item => item.productId === line.productId) ? group : { ...group, lines: [...group.lines, line] });
      setActiveProductId(previous => previous ?? line.productId);
      setProductSelectionError(null);
    } catch {
      setProductSelectionError("Unable to load this product's supplier pricing. Refresh the list and try again.");
    }
  }

  function chooseProducts() {
    setActiveProductId(null);
    setProductSelectionError(null);
    setStage("products");
  }

  function openProduct(productId: string) {
    Keyboard.dismiss();
    setActiveProductId(productId);
    setStage("line");
  }

  function closeProductEditor() {
    Keyboard.dismiss();
    setStage("items");
  }

  function checkInvoice() {
    setShowErrors(true);
    if (reasonError) return false;
    if (totals) return true;
    const incomplete = draft.suppliers.find(group => !groupTotals[group.supplier.id]);
    if (incomplete) {
      setActiveSupplierId(incomplete.supplier.id);
      const line = incomplete.lines.find(item => Object.keys(validation.suppliers[incomplete.supplier.id].lines[item.productId]).length > 0);
      if (line) openProduct(line.productId);
    }
    return false;
  }

  function review() {
    if (checkInvoice()) setStage("review");
  }

  async function save() {
    if (!checkInvoice() || !totals || lock.current) return;
    lock.current = true;
    setSaving(true);
    setSaveError(null);
    setStage("review");
    try {
      if (isEdit) {
        const updated = await editPurchase(initialPurchase.id, initialPurchase.version, draft, totals, reason);
        useLedgerStore.getState().markReportsDirty();
        setStage("saved");
        disablePrevention();
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/purchases/invoice/[id]", params: { id: updated.id } });
      } else {
        setSaved(await createPurchase(draft, totals, requestId));
        useLedgerStore.getState().markReportsDirty();
        setStage("saved");
      }
    } catch (error) { setSaveError(errorMessage(error)); }
    finally { lock.current = false; setSaving(false); }
  }

  if (stage === "supplier") {
    return (
      <>
        <Stack.Screen options={{ title: "Add supplier to invoice" }} />
        <CatalogPicker
          key="suppliers"
          api={suppliersApi}
          singular="supplier"
          plural="suppliers"
          selectedIds={draft.suppliers.map(group => group.supplier.id)}
          onSelect={selectSupplier}
          onClose={() => setStage("form")}
          onCreate={() => router.push("/purchases/suppliers/new")}
        />
      </>
    );
  }

  if (stage === "products" && activeGroup) {
    return (
      <>
        <Stack.Screen options={{ title: `${activeGroup.supplier.name} products` }} />
        <CatalogPicker
          key={activeSupplierId}
          api={pricedProducts}
          singular="product"
          plural="products"
          selectedIds={activeGroup.lines.map(line => line.supplierPriceId)}
          details={product => {
            if (product.piecesPerCrate !== null) {
              const crateMinor = cratePriceMinor(product.purchasePriceMinor, product.piecesPerCrate);
              return `${formatMoney(product.purchasePriceMinor, product.currency)} / pc · ${product.piecesPerCrate} pcs/crate${crateMinor !== null ? ` (${formatMoney(crateMinor, product.currency)}/crate)` : ""}`;
            }
            return `${formatMoney(product.purchasePriceMinor, product.currency)}${product.unit ? ` / ${product.unit}` : ""}`;
          }}
          selectionError={productSelectionError}
          multiple
          onSelect={addProduct}
          onClose={() => setStage(activeProductId ? "line" : activeGroup.lines.length ? "items" : "form")}
          onCreate={() => router.push({ pathname: "/purchases/supplier-pricing/[id]", params: { id: activeGroup.supplier.id } })}
        />
      </>
    );
  }

  if (stage === "line" && activeGroup && activeLine) {
    const previousLine = activeGroup.lines[activeLineIndex - 1];
    const nextLine = activeGroup.lines[activeLineIndex + 1];
    return (
      <KeyboardAvoidingView
        className="flex-1 bg-canvas dark:bg-canvas-dark"
        behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={headerHeight}
      >
        <Stack.Screen options={{ title: `Product ${activeLineIndex + 1} of ${activeGroup.lines.length}` }} />
        <ScrollView
          key={activeLine.productId}
          className="flex-1"
          contentContainerClassName="w-full max-w-2xl self-center gap-3 px-4 pb-4 pt-3 sm:px-6"
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
        >
          <PurchaseLineEditor
            line={activeLine}
            errors={showErrors ? activeValidation?.lines[activeLine.productId] : undefined}
            onChange={changes =>
              updateSupplier(activeGroup.supplier.id, group => ({
                ...group,
                lines: group.lines.map(item =>
                  item.productId === activeLine.productId ? { ...item, ...changes } : item,
                ),
              }))
            }
            onRemove={() => {
              updateSupplier(activeGroup.supplier.id, group => ({
                ...group,
                lines: group.lines.filter(item => item.productId !== activeLine.productId),
              }));
              closeProductEditor();
            }}
          />
        </ScrollView>
        <BottomActionBar>
          <View className="flex-row gap-2">
            <ActionButton
              label="Previous"
              compact
              secondary
              disabled={!previousLine}
              onPress={() => { if (previousLine) openProduct(previousLine.productId); }}
              testID="previous-purchase-product"
            />
            {nextLine ? (
              <>
                <ActionButton label="Done" compact secondary onPress={closeProductEditor} testID="close-purchase-product" />
                <ActionButton
                  label="Next product"
                  compact
                  style={{ flex: 1 }}
                  onPress={() => openProduct(nextLine.productId)}
                  testID="next-purchase-product"
                />
              </>
            ) : (
              <ActionButton label="Done" compact style={{ flex: 1 }} onPress={closeProductEditor} testID="close-purchase-product" />
            )}
          </View>
        </BottomActionBar>
      </KeyboardAvoidingView>
    );
  }

  if (stage === "items" && activeGroup) {
    return (
      <View className="flex-1 bg-canvas dark:bg-canvas-dark">
        <Stack.Screen options={{ title: `${activeGroup.supplier.name} · Products` }} />
        <View className="w-full max-w-2xl flex-row items-center justify-between gap-3 self-center px-4 py-3 sm:px-6">
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
              {activeGroup.lines.length} {activeGroup.lines.length === 1 ? "product" : "products"}
            </Text>
            {incompleteProducts > 0 ? (
              <Text className="text-meta font-medium text-warning dark:text-warning-dark">
                {incompleteProducts} need details
              </Text>
            ) : activeGroup.lines.length > 0 ? (
              <Text className="text-meta text-muted dark:text-muted-dark">All product details complete</Text>
            ) : null}
          </View>
          {activeSubTotal ? (
            <View className="items-end gap-1">
              <Text className="text-meta text-muted dark:text-muted-dark">Product subtotal</Text>
              <Text className="text-body font-bold text-accent dark:text-accent-dark" style={tabularNums}>
                {formatMoney(activeSubTotal.lineNet)}
              </Text>
            </View>
          ) : null}
        </View>
        <FlatList
          className="flex-1"
          contentContainerClassName="w-full max-w-2xl self-center px-4 pb-4 sm:px-6"
          contentInsetAdjustmentBehavior="automatic"
          data={activeGroup.lines}
          keyExtractor={line => line.productId}
          ItemSeparatorComponent={() => <View className="h-px bg-line dark:bg-line-dark" />}
          renderItem={({ item, index }) => {
            const errors = activeValidation?.lines[item.productId] ?? {};
            const incomplete = Object.keys(errors).length > 0;
            const preview = previewPurchaseLine(item);
            const resolved = resolvePurchaseLineQuantity(item);
            const quantity = resolved.quantity
              ? formatCrateBreakdown({
                  quantity: resolved.quantity,
                  piecesPerCrate: item.piecesPerCrate,
                  crateCount: resolved.crateCount,
                  loosePieces: resolved.loosePieces,
                  unit: item.unit,
                })
              : "Enter quantity";
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Edit ${item.productName}${incomplete ? ", needs details" : ""}`}
                onPress={() => openProduct(item.productId)}
                testID={`edit-product-${item.productId}`}
                className={`min-h-16 flex-row items-center gap-3 border-x border-line bg-panel px-3 py-3 active:opacity-70 dark:border-line-dark dark:bg-panel-dark ${index === 0 ? "rounded-t-2xl border-t" : ""} ${index === activeGroup.lines.length - 1 ? "rounded-b-2xl border-b" : ""}`}
              >
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-body font-semibold text-ink dark:text-ink-dark">{item.productName}</Text>
                  <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                    {resolved.quantity ? `${quantity} · ₹${item.unitPrice}` : quantity}
                  </Text>
                  {incomplete ? (
                    <Text className="text-meta font-medium text-warning dark:text-warning-dark">Needs details</Text>
                  ) : null}
                </View>
                {preview ? (
                  <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                    {formatMoney(preview.totalAmountMinor)}
                  </Text>
                ) : null}
                <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={16} tintColor={colors.muted} />
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View className="rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark">
              <Text className="text-body text-muted dark:text-muted-dark">Add products from this supplier to start entering quantities.</Text>
            </View>
          }
        />
        <BottomActionBar>
          <View className="flex-row gap-3">
            <ActionButton label="Back to invoice" compact secondary onPress={() => setStage("form")} testID="close-purchase-products" style={{ flex: 1 }} />
            <ActionButton label="Add products" compact icon={addIcon} onPress={chooseProducts} testID="choose-products" style={{ flex: 1 }} />
          </View>
        </BottomActionBar>
      </View>
    );
  }

  if (stage === "saved" && saved) {
    return (
      <>
        <Stack.Screen options={{ title: "Purchase saved" }} />
        <ScrollView
          className="flex-1 bg-canvas dark:bg-canvas-dark"
          contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pt-4 sm:px-6"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
          contentInsetAdjustmentBehavior="automatic"
        >
          <DocumentHero
            eyebrow="Invoice finalized"
            title={saved.supplierInvoiceNumber ?? saved.invoiceNumber}
            subtitle={saved.supplierInvoiceNumber ? `System ref · ${saved.invoiceNumber}` : undefined}
            statusLabel="Finalized"
            metricLabel="Total payable"
            metricValue={formatMoney(saved.payable)}
            celebrate
            meta={[
              { label: "Date", value: formatBusinessDate(draft.businessDate), tabular: true },
              { label: "Suppliers", value: String(saved.suppliers.length), tabular: true },
              { label: "Items", value: String(productCount), tabular: true },
            ]}
          />

          <View
            className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
            style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
          >
            {saved.suppliers.map((supplier, index) => (
              <View
                key={supplier.supplierId ?? supplier.supplierName}
                className={`flex-row items-center justify-between gap-4 px-4 py-4 ${
                  index < saved.suppliers.length - 1 ? "border-b border-line dark:border-line-dark" : ""
                }`}
              >
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                    {supplier.supplierName}
                  </Text>
                  <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                    Remaining credit {formatMoney(supplier.creditBalanceMinor)}
                  </Text>
                </View>
                <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                  {formatMoney(supplier.payableMinor)}
                </Text>
              </View>
            ))}
          </View>

          <View className="gap-4">
            <ActionButton
              label="Done"
              onPress={() => { disablePrevention(); router.replace("/"); }}
            />
            <ActionButton
              label="Print / Save PDF"
              subtle
              icon={{ ios: "printer", android: "print", web: "print" }}
              onPress={() => router.push({ pathname: "/purchases/print/[id]", params: { id: saved.id } })}
              testID="saved-invoice-print"
            />
            <ActionButton
              label="View saved invoice"
              secondary
              onPress={() => { disablePrevention(); router.replace({ pathname: "/purchases/invoice/[id]", params: { id: saved.id } }); }}
            />
          </View>
        </ScrollView>
      </>
    );
  }

  if (stage === "review") {
    return (
      <View className="flex-1 bg-canvas dark:bg-canvas-dark">
        <Stack.Screen options={{ title: isEdit ? "Review invoice edits" : "Review purchase invoice" }} />
        <ScrollView
          className="flex-1"
          contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4 sm:px-6"
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
        >
          <DocumentHero
            eyebrow={isEdit ? `Edit ${initialPurchase.invoiceNumber}` : "Review invoice"}
            title={draft.invoiceNumber.trim() || formatBusinessDate(draft.businessDate)}
            subtitle={draft.invoiceNumber.trim() ? formatBusinessDate(draft.businessDate) : undefined}
            metricLabel={totals ? "Total payable" : undefined}
            metricValue={totals ? formatMoney(totals.payable) : undefined}
            tone="cobalt"
            meta={[
              { label: "Suppliers", value: String(draft.suppliers.length), tabular: true },
              { label: "Items", value: String(productCount), tabular: true },
            ]}
          />

          <View className="gap-4">
            {draft.suppliers.map(group => {
              const subtotal = groupTotals[group.supplier.id];
              return (
                <View
                  key={group.supplier.id}
                  className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
                  style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
                >
                  <View className="flex-row items-center justify-between gap-4 border-b border-line bg-surface px-4 py-4 dark:border-line-dark dark:bg-surface-dark">
                    <Text className="min-w-0 flex-1 text-body font-bold text-ink dark:text-ink-dark">
                      {group.supplier.name}
                    </Text>
                    {subtotal ? (
                      <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                        {formatMoney(subtotal.payable)}
                      </Text>
                    ) : null}
                  </View>
                  <View className="px-4">
                    {group.lines.map((line, index) => {
                      const calculated = subtotal?.items.find(item => item.productId === line.productId);
                      return (
                        <View
                          key={line.productId}
                          className={`flex-row items-start justify-between gap-4 py-4 ${
                            index < group.lines.length - 1 ? "border-b border-line dark:border-line-dark" : ""
                          }`}
                        >
                          <View className="min-w-0 flex-1 gap-1">
                            <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                              {line.productName}
                            </Text>
                            <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                              {formatCrateBreakdown({
                                quantity: calculated?.quantity ?? line.quantity,
                                piecesPerCrate: line.piecesPerCrate,
                                crateCount: calculated?.crateCount ?? null,
                                loosePieces: calculated?.loosePieces ?? null,
                                unit: line.unit,
                              })} × ₹{line.unitPrice}
                            </Text>
                            <Text className="text-meta text-muted dark:text-muted-dark">
                              Damage: {line.damagedQuantity}{line.piecesPerCrate !== null ? ` ${formatDamageUnitLabel(line.unit, line.piecesPerCrate)}` : ""} · Credit: ₹{line.damageCredit} · LESS: {discountLabel(line)}
                            </Text>
                          </View>
                          {calculated ? (
                            <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                              {formatMoney(calculated.totalAmountMinor)}
                            </Text>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                  {subtotal && (subtotal.tradeDiscount1 > 0 || subtotal.tradeDiscount2 > 0 || subtotal.roundOff !== 0) ? (
                    <View className="gap-1 border-t border-line bg-surface px-4 py-3 dark:border-line-dark dark:bg-surface-dark">
                      <SummaryRow label="Subtotal" value={formatMoney(subtotal.lineNet)} />
                      {subtotal.tradeDiscount1 > 0 ? (
                        <SummaryRow label="Trade Discount (1)" value={`−${formatMoney(subtotal.tradeDiscount1)}`} tone="accent" />
                      ) : null}
                      {subtotal.tradeDiscount2 > 0 ? (
                        <SummaryRow label="Trade Discount (2)" value={`−${formatMoney(subtotal.tradeDiscount2)}`} tone="accent" />
                      ) : null}
                      {subtotal.roundOff !== 0 ? (
                        <>
                          <SummaryRow label="Sub total" value={formatMoney(subtotal.subTotal)} />
                          <SummaryRow label="Round off (R/O)" value={formatSignedMoney(subtotal.roundOff)} tone={subtotal.roundOff < 0 ? "accent" : "muted"} />
                        </>
                      ) : null}
                      <SummaryRow label="Invoice total" value={formatMoney(subtotal.net)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>

          {totals ? <InvoiceTotals totals={totals} /> : null}
          {isEdit && reason.trim() ? (
            <FormSection title="Edit reason">
              <Text className="text-body text-ink dark:text-ink-dark">{reason.trim()}</Text>
            </FormSection>
          ) : null}
          {saveError ? (
            <View
              className="rounded-2xl border border-danger bg-dangersoft px-4 py-4 dark:border-danger-dark dark:bg-dangersoft-dark"
              style={{ borderCurve: "continuous" }}
            >
              <Text accessibilityRole="alert" className="text-body text-danger dark:text-danger-dark">
                {saveError}
              </Text>
            </View>
          ) : null}
        </ScrollView>

        <BottomActionBar>
          <ActionButton
            label={saving ? "Saving…" : isEdit ? "Save invoice changes" : "Save complete invoice"}
            onPress={() => void save()}
            busy={saving}
            disabled={!totals}
            testID="save-purchase"
          />
          <ActionButton
            label="Continue editing"
            secondary
            compact
            disabled={saving}
            onPress={() => setStage("form")}
          />
        </BottomActionBar>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <Stack.Screen options={{ title: isEdit ? `Edit ${initialPurchase.supplierInvoiceNumber ?? initialPurchase.invoiceNumber}` : "New purchase invoice" }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4 sm:px-6"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <FormSection title="Invoice details">
          <BusinessDateField
            value={draft.businessDate}
            onChange={businessDate => setDraft(previous => ({ ...previous, businessDate }))}
            error={showErrors ? validation.businessDate : undefined}
          />
          <FormField
            label="Invoice number"
            placeholder="Enter invoice number (optional)"
            hint="Single invoice number for all suppliers on this purchase."
            value={draft.invoiceNumber}
            onChangeText={invoiceNumber => setDraft(previous => ({ ...previous, invoiceNumber }))}
            autoCapitalize="characters"
            autoCorrect={false}
            testID="invoice-number"
          />
        </FormSection>

        <View className="gap-4">
          <View className="flex-row items-center justify-between gap-4 px-1">
            <Text
              className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
              accessibilityRole="header"
            >
              Suppliers ({draft.suppliers.length})
            </Text>
            <ActionButton
              label="Add supplier"
              compact
              subtle
              onPress={() => setStage("supplier")}
              icon={addIcon}
              testID="choose-supplier"
            />
          </View>
          {!draft.suppliers.length ? (
            <View
              className="rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
              style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
            >
              <Text className="text-body text-muted dark:text-muted-dark">
                Add every supplier who delivered products for this invoice.
              </Text>
            </View>
          ) : null}
          {showErrors && validation.supplier ? (
            <Text accessibilityRole="alert" className="px-1 text-meta font-medium text-danger dark:text-danger-dark">
              {validation.supplier}
            </Text>
          ) : null}
          {draft.suppliers.map(group => {
            const id = group.supplier.id;
            const selected = id === activeSupplierId;
            const subtotal = groupTotals[id];
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Edit ${group.supplier.name}`}
                testID={`edit-supplier-${id}`}
                onPress={() => setActiveSupplierId(id)}
                className={`flex-row items-center justify-between gap-4 rounded-2xl border px-4 py-4 active:opacity-80 ${
                  selected
                    ? "border-accent bg-accenttint dark:border-accent-dark dark:bg-accenttint-dark"
                    : "border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
                }`}
                style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
              >
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                    {group.supplier.name}
                  </Text>
                  <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                    {group.lines.length} {group.lines.length === 1 ? "product" : "products"}
                    {subtotal ? ` · ${formatMoney(subtotal.payable)} payable` : ""}
                  </Text>
                  {showErrors && !subtotal ? (
                    <Text className="text-meta font-medium text-danger dark:text-danger-dark">
                      Details incomplete
                    </Text>
                  ) : null}
                </View>
                <Text className="text-meta font-semibold text-accent dark:text-accent-dark">
                  {selected ? "Editing" : "Edit"}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {activeGroup ? (
          <>
            <View className="flex-row items-center justify-between gap-4 border-t border-line pt-6 dark:border-line-dark">
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark">
                  Editing supplier
                </Text>
                <Text
                  className="text-heading font-bold tracking-tight text-ink dark:text-ink-dark"
                  accessibilityRole="header"
                >
                  {activeGroup.supplier.name}
                </Text>
              </View>
              <ActionButton
                label="Remove"
                accessibilityLabel={`Remove ${activeGroup.supplier.name} from invoice`}
                destructive
                compact
                icon={removeIcon}
                onPress={() => removeSupplier(activeGroup)}
                testID="remove-supplier"
              />
            </View>

            <View className="gap-4">
              <View className="flex-row items-center justify-between gap-4 px-1">
                <Text
                  className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
                  accessibilityRole="header"
                >
                  Products
                </Text>
              </View>
              {showErrors && activeValidation?.products ? (
                <Text accessibilityRole="alert" className="px-1 text-meta font-medium text-danger dark:text-danger-dark">
                  {activeValidation.products}
                </Text>
              ) : null}
              <View
                className="gap-3 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
                style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
              >
                {activeGroup.lines.length > 0 ? (
                  <>
                    <View className="flex-row items-center justify-between gap-3">
                      <View className="min-w-0 flex-1 gap-1">
                        <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                          {activeGroup.lines.length} {activeGroup.lines.length === 1 ? "product added" : "products added"}
                        </Text>
                        <Text className={`text-meta ${incompleteProducts ? "font-medium text-warning dark:text-warning-dark" : "text-muted dark:text-muted-dark"}`}>
                          {incompleteProducts ? `${incompleteProducts} need details` : "All product details complete"}
                        </Text>
                      </View>
                      {activeSubTotal ? (
                        <View className="items-end gap-1">
                          <Text className="text-meta text-muted dark:text-muted-dark">Product subtotal</Text>
                          <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                            {formatMoney(activeSubTotal.lineNet)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <View className="flex-row gap-3">
                      <ActionButton
                        label="View / edit products"
                        compact
                        subtle
                        style={{ flex: 1 }}
                        onPress={() => setStage("items")}
                        testID="manage-purchase-products"
                      />
                      <ActionButton label="Add products" compact secondary icon={addIcon} onPress={chooseProducts} testID="choose-products" />
                    </View>
                  </>
                ) : (
                  <ActionButton label="Add products" icon={addIcon} onPress={chooseProducts} testID="choose-products" />
                )}
              </View>
            </View>

            <FormSection title="Trade discounts & round off">
              <View className="flex-row items-start gap-4">
                <View className="flex-1">
                  <FormField
                    label="Trade Discount (1) (₹)"
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    value={activeGroup.tradeDiscount1}
                    onChangeText={tradeDiscount1 =>
                      updateSupplier(activeGroup.supplier.id, group => ({ ...group, tradeDiscount1 }))
                    }
                    error={showErrors ? activeValidation?.adjustments?.tradeDiscount1 : undefined}
                    testID="trade-discount-1"
                  />
                </View>
                <View className="flex-1">
                  <FormField
                    label="Trade Discount (2) (₹)"
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    value={activeGroup.tradeDiscount2}
                    onChangeText={tradeDiscount2 =>
                      updateSupplier(activeGroup.supplier.id, group => ({ ...group, tradeDiscount2 }))
                    }
                    error={showErrors ? activeValidation?.adjustments?.tradeDiscount2 : undefined}
                    testID="trade-discount-2"
                  />
                </View>
              </View>
              <FormField
                label="Round off / Others (R/O) (₹)"
                placeholder="0.00"
                hint="Negative to deduct (e.g. -0.06) or positive to add."
                keyboardType="numbers-and-punctuation"
                value={activeGroup.roundOff}
                onChangeText={roundOff =>
                  updateSupplier(activeGroup.supplier.id, group => ({ ...group, roundOff }))
                }
                error={showErrors ? activeValidation?.adjustments?.roundOff : undefined}
                testID="round-off"
              />
              {activeSubTotal ? (
                <View className="gap-2 border-t border-line pt-4 dark:border-line-dark">
                  <SummaryRow label="Line subtotal" value={formatMoney(activeSubTotal.lineNet)} />
                  {activeSubTotal.tradeDiscount1 > 0 ? (
                    <SummaryRow
                      label="Trade Discount (1)"
                      value={`−${formatMoney(activeSubTotal.tradeDiscount1)}`}
                      tone="accent"
                    />
                  ) : null}
                  {activeSubTotal.tradeDiscount2 > 0 ? (
                    <SummaryRow
                      label="Trade Discount (2)"
                      value={`−${formatMoney(activeSubTotal.tradeDiscount2)}`}
                      tone="accent"
                    />
                  ) : null}
                  <SummaryRow label="Sub total" value={formatMoney(activeSubTotal.subTotal)} />
                  <View className="flex-row items-center justify-between gap-4 pt-1">
                    <Text className="min-w-0 flex-1 text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                      Nearest ₹1 round off: {formatSignedMoney(activeSubTotal.suggestedRoundOff)}
                    </Text>
                    <ActionButton
                      label="Round to ₹1"
                      secondary
                      compact
                      onPress={() =>
                        updateSupplier(activeGroup.supplier.id, group => ({
                          ...group,
                          roundOff: signedMoneyInput(activeSubTotal.suggestedRoundOff),
                        }))
                      }
                      testID="auto-round-off"
                    />
                  </View>
                  {activeTotals && activeTotals.roundOff !== 0 ? (
                    <SummaryRow
                      label="Round off (R/O)"
                      value={formatSignedMoney(activeTotals.roundOff)}
                      tone={activeTotals.roundOff < 0 ? "accent" : "muted"}
                    />
                  ) : null}
                  {activeTotals ? (
                    <SummaryRow label="Invoice total" value={formatMoney(activeTotals.net)} />
                  ) : null}
                </View>
              ) : null}
            </FormSection>

            <FormSection title="Supplier credit">
              <View className="flex-row items-center justify-between gap-4">
                <Text className="text-body text-muted dark:text-muted-dark">
                  {activePrevious ? "Current credit balance" : "Available prior credit"}
                </Text>
                <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                  {activeCredit?.balance != null ? formatMoney(activeCredit.balance) : "Loading…"}
                </Text>
              </View>
              {activePrevious ? (
                <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                  Previously on this invoice: applied {formatMoney(activePrevious.appliedMinor)} · earned {formatMoney(activePrevious.earnedMinor)}
                  {activePrevious.paidMinor > 0 ? ` · paid ${formatMoney(activePrevious.paidMinor)}` : ""}
                </Text>
              ) : null}
              {activeCredit?.error ? (
                <View className="gap-2">
                  <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
                    {activeCredit.error}
                  </Text>
                  <ActionButton
                    label="Retry balance"
                    secondary
                    compact
                    onPress={() => setBalanceReload(value => value + 1)}
                  />
                </View>
              ) : null}
              <FormField
                label="Credit to apply (₹)"
                value={activeGroup.creditApplied}
                keyboardType="decimal-pad"
                onChangeText={creditApplied =>
                  updateSupplier(activeGroup.supplier.id, group => ({ ...group, creditApplied }))
                }
                testID="credit-applied"
              />
              {activeTotals ? (
                <View className="flex-row items-center justify-between border-t border-line pt-4 dark:border-line-dark">
                  <Text className="text-body font-semibold text-ink dark:text-ink-dark">Supplier payable</Text>
                  <Text className="text-body font-bold text-accent dark:text-accent-dark" style={tabularNums}>
                    {formatMoney(activeTotals.payable)}
                  </Text>
                </View>
              ) : null}
              {showErrors && activeError ? (
                <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
                  {activeError}
                </Text>
              ) : null}
            </FormSection>

            <ActionButton
              label="Add another supplier to invoice"
              secondary
              onPress={() => setStage("supplier")}
              icon={addIcon}
              testID="add-another-supplier"
            />
          </>
        ) : null}

        {isEdit ? (
          <FormSection title="Correction reason (required)">
            <FormField
              label="Reason for editing finalized invoice"
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. Corrected unit price or crate count from supplier bill"
              maxLength={500}
              multiline
              error={showErrors ? reasonError : undefined}
              testID="purchase-edit-reason"
            />
          </FormSection>
        ) : null}

        {totals ? <InvoiceTotals totals={totals} /> : null}
        {showErrors && totalsError ? (
          <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
            {totalsError}
          </Text>
        ) : null}
        {showErrors && !validation.valid ? (
          <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
            Complete the highlighted fields for all suppliers.
          </Text>
        ) : null}
        {showErrors && validation.valid && !balancesLoaded ? (
          <Text accessibilityRole="alert" className="text-meta text-muted dark:text-muted-dark">
            Wait for all supplier credit balances to load.
          </Text>
        ) : null}
      </ScrollView>

      <BottomActionBar>
        {totals ? (
          <View className="flex-row items-center justify-between gap-4 px-1 pb-1">
            <Text className="text-meta font-medium text-muted dark:text-muted-dark" style={tabularNums}>
              {draft.suppliers.length} {draft.suppliers.length === 1 ? "supplier" : "suppliers"} · {productCount}{" "}
              {productCount === 1 ? "item" : "items"}
            </Text>
            <Text className="text-heading font-bold tracking-tight text-accent dark:text-accent-dark" style={tabularNums}>
              {formatMoney(totals.payable)}
            </Text>
          </View>
        ) : null}
        <View className="flex-row gap-4">
          <ActionButton
            label="Review"
            secondary
            onPress={review}
            testID="review-purchase"
          />
          <ActionButton
            label={saving ? "Saving…" : isEdit ? "Save changes" : "Save complete invoice"}
            onPress={() => void save()}
            busy={saving}
            testID="save-purchase"
            style={{ flex: 1 }}
          />
        </View>
      </BottomActionBar>
    </View>
  );
}

function InvoiceTotals({ totals }: { totals: ReturnType<typeof purchaseTotals> }) {
  return (
    <SummaryCard title="Payment summary" totalLabel="Total payable" totalValue={formatMoney(totals.payable)}>
      <SummaryRow label="Gross purchase" value={formatMoney(totals.gross)} />
      <SummaryRow
        label="Company LESS"
        value={totals.discount > 0 ? `−${formatMoney(totals.discount)}` : formatMoney(0)}
        tone={totals.discount > 0 ? "accent" : "default"}
      />
      {totals.tradeDiscount1 > 0 ? (
        <SummaryRow
          label="Trade Discount (1)"
          value={`−${formatMoney(totals.tradeDiscount1)}`}
          tone="accent"
        />
      ) : null}
      {totals.tradeDiscount2 > 0 ? (
        <SummaryRow
          label="Trade Discount (2)"
          value={`−${formatMoney(totals.tradeDiscount2)}`}
          tone="accent"
        />
      ) : null}
      {totals.roundOff !== 0 ? (
        <>
          <SummaryRow label="Sub total" value={formatMoney(totals.subTotal)} />
          <SummaryRow
            label="Round off (R/O)"
            value={formatSignedMoney(totals.roundOff)}
            tone={totals.roundOff < 0 ? "accent" : "muted"}
          />
        </>
      ) : null}
      <SummaryRow label="Invoice total" value={formatMoney(totals.net)} />
      <SummaryRow
        label="Prior credit applied"
        value={totals.applied > 0 ? `−${formatMoney(totals.applied)}` : formatMoney(0)}
        tone={totals.applied > 0 ? "accent" : "default"}
      />
      <SummaryRow
        label="New damage credit"
        value={totals.earned > 0 ? `+${formatMoney(totals.earned)}` : formatMoney(0)}
        tone={totals.earned > 0 ? "accent" : "default"}
      />
    </SummaryCard>
  );
}
