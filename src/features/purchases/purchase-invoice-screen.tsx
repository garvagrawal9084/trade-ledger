import { router, Stack, usePreventRemove } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import type { MasterRecord } from "@/features/master-data/api";
import { suppliersApi } from "@/features/suppliers/api";
import { errorMessage } from "@/services/api";
import { formatMoney } from "@/utils/money";
import { BusinessDateField } from "./business-date-field";
import { currentBusinessDate, formatBusinessDate } from "./business-date";
import { CatalogPicker } from "./catalog-picker";
import { createPurchaseLine, createSupplierDraft, emptyPurchaseDraft, parsePurchaseDiscount, purchaseTotals, supplierPurchaseTotals, validatePurchaseDraft, type PurchaseLineDraft, type SupplierPurchaseDraft } from "./draft";
import { PurchaseLineEditor } from "./purchase-line-editor";
import { pricesForSupplier, readSupplierPrice, type SupplierPrice } from "./supplier-pricing-api";
import { createPurchase, getCreditBalance } from "./purchase-api";

type Stage = "form" | "supplier" | "products" | "review" | "saved";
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

export function PurchaseInvoiceScreen() {
  const insets = useSafeAreaInsets();
  const [initialDate] = useState(currentBusinessDate);
  const [draft, setDraft] = useState(() => emptyPurchaseDraft(initialDate));
  const [stage, setStage] = useState<Stage>("form");
  const [activeSupplierId, setActiveSupplierId] = useState<string | null>(null);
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
      try { groupTotals[id] = supplierPurchaseTotals(group, credit.balance); }
      catch (error) { groupErrors[id] = error instanceof Error ? error.message : "Invalid supplier totals."; }
    }
  }
  const balancesLoaded = draft.suppliers.every(group => balances[group.supplier.id] !== undefined);
  let totals: ReturnType<typeof purchaseTotals> | null = null;
  let totalsError: string | null = null;
  if (validation.valid && balancesLoaded) {
    try { totals = purchaseTotals(draft, balances); }
    catch (error) { totalsError = error instanceof Error ? error.message : "Invalid purchase totals."; }
  }
  const activeCredit = activeSupplierId && creditState[activeSupplierId]?.version === creditVersion ? creditState[activeSupplierId] : null;
  const activeValidation = activeSupplierId ? validation.suppliers[activeSupplierId] : undefined;
  const activeTotals = activeSupplierId ? groupTotals[activeSupplierId] : undefined;
  const activeError = activeSupplierId ? groupErrors[activeSupplierId] : undefined;
  const productCount = draft.suppliers.reduce((sum, group) => sum + group.lines.length, 0);
  const dirty = draft.businessDate !== initialDate || draft.invoiceNumber.trim() !== "" || draft.suppliers.length > 0;

  const disablePrevention = usePreventRemove(stage !== "saved" && (dirty || stage !== "form"), ({ repeat }) => {
    if (lock.current) return;
    if (stage !== "form") {
      setStage("form");
      return;
    }
    confirmChange("Discard purchase invoice?", "All unsaved supplier and product details will be lost.", "Discard", () => {
      setDraft(emptyPurchaseDraft(initialDate));
      repeat();
    });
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
      setProductSelectionError(null);
    } catch {
      setProductSelectionError("Unable to load this product's supplier pricing. Refresh the list and try again.");
    }
  }

  function chooseProducts() {
    setProductSelectionError(null);
    setStage("products");
  }

  function checkInvoice() {
    setShowErrors(true);
    if (totals) return true;
    const incomplete = draft.suppliers.find(group => !groupTotals[group.supplier.id]);
    if (incomplete) setActiveSupplierId(incomplete.supplier.id);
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
      setSaved(await createPurchase(draft, totals, requestId));
      setStage("saved");
    } catch (error) { setSaveError(errorMessage(error)); }
    finally { lock.current = false; setSaving(false); }
  }

  if (stage === "supplier") {
    return <>
      <Stack.Screen options={{ title: "Add supplier to invoice" }} />
      <CatalogPicker key="suppliers" api={suppliersApi} singular="supplier" plural="suppliers" selectedIds={draft.suppliers.map(group => group.supplier.id)}
        onSelect={selectSupplier} onClose={() => setStage("form")} onCreate={() => router.push("/purchases/suppliers/new")} />
    </>;
  }

  if (stage === "products" && activeGroup) {
    return <>
      <Stack.Screen options={{ title: `${activeGroup.supplier.name} products` }} />
      <CatalogPicker key={activeSupplierId} api={pricedProducts} singular="product" plural="products" selectedIds={activeGroup.lines.map(line => line.supplierPriceId)}
        details={product => `${formatMoney(product.purchasePriceMinor, product.currency)}${product.unit ? ` / ${product.unit}` : ""}`}
        selectionError={productSelectionError} multiple onSelect={addProduct} onClose={() => setStage("form")} onCreate={() => router.push({ pathname: "/purchases/supplier-pricing/[id]", params: { id: activeGroup.supplier.id } })} />
    </>;
  }

  return (
    <>
      <Stack.Screen options={{ title: stage === "review" ? "Review purchase invoice" : stage === "saved" ? "Purchase saved" : "New purchase invoice" }} />
      <ScrollView className="flex-1 bg-canvas dark:bg-canvas-dark" contentContainerClassName="w-full max-w-2xl self-center gap-6 px-5 pt-5"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 12 }} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        {stage === "saved" && saved ? (
          <>
            <View className="gap-5 rounded-3xl bg-hero p-5" style={{ borderCurve: "continuous" }}>
              <View className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-xs font-semibold uppercase tracking-widest text-heromuted">Invoice saved</Text>
                  <Text selectable className="text-2xl font-bold tracking-tight text-heroink">{saved.supplierInvoiceNumber ?? saved.invoiceNumber}</Text>
                  {saved.supplierInvoiceNumber ? <Text selectable className="text-xs text-heromuted">System ref · {saved.invoiceNumber}</Text> : null}
                </View>
                <View className="rounded-full bg-herosoft px-3 py-1.5">
                  <Text className="text-xs font-semibold text-heroink">Finalized</Text>
                </View>
              </View>
              <View className="gap-1">
                <Text className="text-xs font-medium text-heromuted">Total payable</Text>
                <Text className="text-[34px] font-bold tracking-tight text-heroink" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(saved.payable)}</Text>
              </View>
              <View className="flex-row flex-wrap gap-x-5 gap-y-2 border-t border-herosoft pt-4">
                <View className="gap-0.5">
                  <Text className="text-[11px] uppercase tracking-wider text-heromuted">Date</Text>
                  <Text className="text-sm font-semibold text-heroink">{formatBusinessDate(draft.businessDate)}</Text>
                </View>
                <View className="gap-0.5">
                  <Text className="text-[11px] uppercase tracking-wider text-heromuted">Suppliers</Text>
                  <Text className="text-sm font-semibold text-heroink" style={{ fontVariant: ["tabular-nums"] }}>{saved.suppliers.length}</Text>
                </View>
                <View className="gap-0.5">
                  <Text className="text-[11px] uppercase tracking-wider text-heromuted">Items</Text>
                  <Text className="text-sm font-semibold text-heroink" style={{ fontVariant: ["tabular-nums"] }}>{productCount}</Text>
                </View>
              </View>
            </View>
            <View className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark" style={{ borderCurve: "continuous" }}>
              {saved.suppliers.map((supplier, index) => (
                <View key={supplier.supplierId ?? supplier.supplierName} className={`flex-row items-center justify-between gap-3 px-4 py-3.5 ${index < saved.suppliers.length - 1 ? "border-b border-line dark:border-line-dark" : ""}`}>
                  <View className="min-w-0 flex-1 gap-0.5">
                    <Text className="text-base font-semibold text-ink dark:text-ink-dark">{supplier.supplierName}</Text>
                    <Text className="text-xs text-muted dark:text-muted-dark" style={{ fontVariant: ["tabular-nums"] }}>Remaining credit {formatMoney(supplier.creditBalanceMinor)}</Text>
                  </View>
                  <Text className="text-base font-bold text-ink dark:text-ink-dark" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(supplier.payableMinor)}</Text>
                </View>
              ))}
            </View>
            <ActionButton label="View saved invoice" secondary onPress={() => { disablePrevention(); router.replace({ pathname: "/purchases/invoice/[id]", params: { id: saved.id } }); }} />
            <ActionButton label="Done" onPress={() => { disablePrevention(); router.replace("/"); }} />
          </>
        ) : stage === "review" ? (
          <>
            <View className="gap-4 rounded-3xl bg-hero p-5" style={{ borderCurve: "continuous" }}>
              <View className="gap-1">
                <Text className="text-xs font-semibold uppercase tracking-widest text-heromuted">Review invoice</Text>
                <Text className="text-2xl font-bold tracking-tight text-heroink">{draft.invoiceNumber.trim() || formatBusinessDate(draft.businessDate)}</Text>
                {draft.invoiceNumber.trim() ? <Text className="text-xs text-heromuted">{formatBusinessDate(draft.businessDate)}</Text> : null}
              </View>
              {totals ? (
                <View className="gap-1">
                  <Text className="text-xs font-medium text-heromuted">Total payable</Text>
                  <Text className="text-[34px] font-bold tracking-tight text-heroink" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(totals.payable)}</Text>
                </View>
              ) : null}
              <Text className="border-t border-herosoft pt-3 text-xs text-heromuted">{draft.suppliers.length} {draft.suppliers.length === 1 ? "supplier" : "suppliers"} · {productCount} {productCount === 1 ? "item" : "items"}</Text>
            </View>
            {draft.suppliers.map(group => {
              const subtotal = groupTotals[group.supplier.id];
              return (
                <View key={group.supplier.id} className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark" style={{ borderCurve: "continuous" }}>
                  <View className="flex-row items-center justify-between gap-3 border-b border-line bg-canvas px-4 py-3.5 dark:border-line-dark dark:bg-canvas-dark">
                    <Text className="min-w-0 flex-1 text-base font-bold text-ink dark:text-ink-dark">{group.supplier.name}</Text>
                    {subtotal ? <Text className="text-base font-bold text-ink dark:text-ink-dark" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(subtotal.payable)}</Text> : null}
                  </View>
                  <View className="px-4">
                    {group.lines.map((line, index) => {
                      const calculated = subtotal?.items.find(item => item.productId === line.productId);
                      return (
                        <View key={line.productId} className={`flex-row items-start justify-between gap-3 py-3.5 ${index < group.lines.length - 1 ? "border-b border-line dark:border-line-dark" : ""}`}>
                          <View className="min-w-0 flex-1 gap-1">
                            <Text className="text-[15px] font-semibold text-ink dark:text-ink-dark">{line.productName}</Text>
                            <Text className="text-xs text-muted dark:text-muted-dark" style={{ fontVariant: ["tabular-nums"] }}>{line.quantity} {line.unit ?? "units"} × ₹{line.unitPrice}</Text>
                            <Text className="text-xs text-muted dark:text-muted-dark">Damage: {line.damagedQuantity} · Credit: ₹{line.damageCredit} · LESS: {discountLabel(line)}</Text>
                          </View>
                          {calculated ? <Text className="text-[15px] font-semibold text-ink dark:text-ink-dark" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(calculated.totalAmountMinor)}</Text> : null}
                        </View>
                      );
                    })}
                  </View>
                </View>
              );
            })}
            {totals ? <InvoiceTotals totals={totals} /> : null}
            {saveError ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{saveError}</Text> : null}
            <ActionButton label={saving ? "Saving…" : "Save complete invoice"} onPress={() => void save()} busy={saving} disabled={!totals} testID="save-purchase" />
            <ActionButton label="Continue editing" secondary disabled={saving} onPress={() => setStage("form")} />
          </>
        ) : (
          <>
            <FormSection title="Invoice details">
              <BusinessDateField value={draft.businessDate} onChange={businessDate => setDraft(previous => ({ ...previous, businessDate }))} error={showErrors ? validation.businessDate : undefined} />
              <FormField label="Invoice number" placeholder="Enter invoice number (optional)" hint="Single invoice number for all suppliers on this purchase."
                value={draft.invoiceNumber} onChangeText={invoiceNumber => setDraft(previous => ({ ...previous, invoiceNumber }))}
                autoCapitalize="characters" autoCorrect={false} testID="invoice-number" />
            </FormSection>
            <View className="gap-3">
              <View className="flex-row items-center justify-between gap-3">
                <Text className="text-lg font-semibold text-ink dark:text-ink-dark" accessibilityRole="header">Suppliers ({draft.suppliers.length})</Text>
                <ActionButton label="Add supplier" compact onPress={() => setStage("supplier")} icon={addIcon} testID="choose-supplier" />
              </View>
              {!draft.suppliers.length ? <Text className="text-sm leading-5 text-muted dark:text-muted-dark">Add every supplier who delivered products for this invoice.</Text> : null}
              {showErrors && validation.supplier ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{validation.supplier}</Text> : null}
              {draft.suppliers.map(group => {
                const id = group.supplier.id;
                const selected = id === activeSupplierId;
                const subtotal = groupTotals[id];
                return <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`Edit ${group.supplier.name}`}
                  testID={`edit-supplier-${id}`} onPress={() => setActiveSupplierId(id)}
                  className={`flex-row items-center justify-between gap-3 rounded-xl border bg-panel px-4 py-3 dark:bg-panel-dark ${selected ? "border-accent dark:border-accent-dark" : "border-line dark:border-line-dark"}`}>
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="font-semibold text-ink dark:text-ink-dark">{group.supplier.name}</Text>
                    <Text className="text-sm text-muted dark:text-muted-dark">{group.lines.length} {group.lines.length === 1 ? "product" : "products"}{subtotal ? ` · ${formatMoney(subtotal.payable)} payable` : ""}</Text>
                    {showErrors && !subtotal ? <Text className="text-xs text-danger dark:text-danger-dark">Details incomplete</Text> : null}
                  </View>
                  <Text className="text-sm font-semibold text-accent dark:text-accent-dark">{selected ? "Editing" : "Edit"}</Text>
                </Pressable>;
              })}
            </View>
            {activeGroup ? <>
              <View className="flex-row items-center justify-between gap-3 border-t border-line pt-5 dark:border-line-dark">
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="text-xs font-semibold uppercase tracking-widest text-muted dark:text-muted-dark">Editing supplier</Text>
                  <Text className="text-lg font-semibold text-ink dark:text-ink-dark" accessibilityRole="header">{activeGroup.supplier.name}</Text>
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
              <View className="gap-3">
                <View className="flex-row items-center justify-between gap-3">
                  <Text className="text-lg font-semibold text-ink dark:text-ink-dark" accessibilityRole="header">Products ({activeGroup.lines.length})</Text>
                  <ActionButton label="Add products" compact onPress={chooseProducts} icon={addIcon} testID="choose-products" />
                </View>
                {showErrors && activeValidation?.products ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{activeValidation.products}</Text> : null}
                {activeGroup.lines.map(line => <PurchaseLineEditor key={`${activeGroup.supplier.id}-${line.productId}`} line={line}
                  errors={showErrors ? activeValidation?.lines[line.productId] : undefined}
                  onChange={changes => updateSupplier(activeGroup.supplier.id, group => ({ ...group, lines: group.lines.map(item => item.productId === line.productId ? { ...item, ...changes } : item) }))}
                  onRemove={() => updateSupplier(activeGroup.supplier.id, group => ({ ...group, lines: group.lines.filter(item => item.productId !== line.productId) }))} />)}
                {activeGroup.lines.length > 0 ? <ActionButton label="Add another product" secondary onPress={chooseProducts} icon={addIcon} testID="add-another-product" /> : null}
              </View>
              <FormSection title="Supplier credit">
                <Text className="text-base font-semibold text-ink dark:text-ink-dark">Available prior credit: {activeCredit?.balance != null ? formatMoney(activeCredit.balance) : "Loading…"}</Text>
                {activeCredit?.error ? <><Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{activeCredit.error}</Text><ActionButton label="Retry balance" secondary onPress={() => setBalanceReload(value => value + 1)} /></> : null}
                <FormField label="Credit to apply (₹)" value={activeGroup.creditApplied} keyboardType="decimal-pad" onChangeText={creditApplied => updateSupplier(activeGroup.supplier.id, group => ({ ...group, creditApplied }))} testID="credit-applied" />
                {activeTotals ? <Text className="text-base font-semibold text-ink dark:text-ink-dark">Supplier payable {formatMoney(activeTotals.payable)}</Text> : null}
                {showErrors && activeError ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{activeError}</Text> : null}
              </FormSection>
              <ActionButton label="Add another supplier to invoice" secondary onPress={() => setStage("supplier")} icon={addIcon} testID="add-another-supplier" />
            </> : null}
            {totals ? <InvoiceTotals totals={totals} /> : null}
            {showErrors && totalsError ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{totalsError}</Text> : null}
            {showErrors && !validation.valid ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">Complete the highlighted fields for all suppliers.</Text> : null}
            {showErrors && validation.valid && !balancesLoaded ? <Text accessibilityRole="alert" className="text-sm text-muted dark:text-muted-dark">Wait for all supplier credit balances to load.</Text> : null}
            <ActionButton label="Save complete invoice" onPress={() => void save()} testID="save-purchase" />
            <ActionButton label="Review invoice" secondary onPress={review} testID="review-purchase" />
          </>
        )}
      </ScrollView>
    </>
  );
}

function InvoiceTotals({ totals }: { totals: ReturnType<typeof purchaseTotals> }) {
  const rows = [
    ["Gross purchase", formatMoney(totals.gross), false],
    ["Company LESS", totals.discount > 0 ? `−${formatMoney(totals.discount)}` : formatMoney(0), totals.discount > 0],
    ["Invoice total", formatMoney(totals.net), false],
    ["Prior credit applied", totals.applied > 0 ? `−${formatMoney(totals.applied)}` : formatMoney(0), totals.applied > 0],
    ["New damage credit", totals.earned > 0 ? `+${formatMoney(totals.earned)}` : formatMoney(0), totals.earned > 0],
  ] as const;
  return (
    <View className="gap-3 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark" style={{ borderCurve: "continuous" }}>
      <Text accessibilityRole="header" className="text-xs font-semibold uppercase tracking-widest text-muted dark:text-muted-dark">Payment summary</Text>
      <View className="gap-2">
        {rows.map(([label, value, highlight]) => (
          <View key={label} className="flex-row items-center justify-between gap-3">
            <Text className="flex-1 text-sm text-muted dark:text-muted-dark">{label}</Text>
            <Text className={`text-sm font-semibold ${highlight ? "text-accent dark:text-accent-dark" : "text-ink dark:text-ink-dark"}`} style={{ fontVariant: ["tabular-nums"] }}>{value}</Text>
          </View>
        ))}
      </View>
      <View className="flex-row items-center justify-between border-t border-line pt-3 dark:border-line-dark">
        <Text className="text-base font-bold text-ink dark:text-ink-dark">Total payable</Text>
        <Text className="text-xl font-bold text-accent dark:text-accent-dark" style={{ fontVariant: ["tabular-nums"] }}>{formatMoney(totals.payable)}</Text>
      </View>
    </View>
  );
}
