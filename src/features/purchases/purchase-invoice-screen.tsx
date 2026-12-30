import { router, Stack, usePreventRemove } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import type { MasterRecord } from "@/features/master-data/api";
import { suppliersApi } from "@/features/suppliers/api";
import { errorMessage } from "@/services/api";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";
import { BusinessDateField } from "./business-date-field";
import { currentBusinessDate } from "./business-date";
import { CatalogPicker } from "./catalog-picker";
import { createPurchaseLine, emptyPurchaseDraft, parsePurchaseDiscount, purchaseTotals, validatePurchaseDraft, type PurchaseLineDraft } from "./draft";
import { PurchaseLineEditor } from "./purchase-line-editor";
import { pricesForSupplier, readSupplierPrice, type SupplierPrice } from "./supplier-pricing-api";
import { createPurchase, getCreditBalance } from "./purchase-api";

type Stage = "form" | "supplier" | "products" | "review" | "saved";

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
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const [initialDate] = useState(currentBusinessDate);
  const [draft, setDraft] = useState(() => emptyPurchaseDraft(initialDate));
  const [stage, setStage] = useState<Stage>("form");
  const [productSelectionError, setProductSelectionError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [creditState, setCreditState] = useState<{ supplierId: string; version: number; balance: number | null; error: string | null } | null>(null);
  const [balanceReload, setBalanceReload] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof createPurchase>> | null>(null);
  const lock = useRef(false);
  const [requestId] = useState(() => `purchase-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);
  const supplierId = draft.supplier?.id;
  const currentCredit = creditState?.supplierId === supplierId && creditState?.version === balanceReload ? creditState : null;
  const balance = currentCredit?.balance ?? null;
  const balanceError = currentCredit?.error ?? null;
  const pricedProducts = useMemo(() => pricesForSupplier(supplierId ?? ""), [supplierId]);
  useEffect(() => {
    if (!supplierId) return;
    const controller = new AbortController();
    getCreditBalance(supplierId, controller.signal).then(value => {
      if (!controller.signal.aborted) setCreditState({ supplierId, version: balanceReload, balance: value, error: null });
    }).catch(error => { if (!controller.signal.aborted) setCreditState({ supplierId, version: balanceReload, balance: null, error: errorMessage(error) }); });
    return () => controller.abort();
  }, [supplierId, balanceReload]);
  const validation = validatePurchaseDraft(draft);
  let totals: ReturnType<typeof purchaseTotals> | null = null;
  let totalsError: string | null = null;
  if (validation.valid && balance !== null) {
    try { totals = purchaseTotals(draft, balance); }
    catch (error) { totalsError = error instanceof Error ? error.message : "Invalid purchase totals."; }
  }
  const dirty = draft.businessDate !== initialDate || !!draft.supplier || !!draft.supplierInvoiceNumber || draft.lines.length > 0;

  const disablePrevention = usePreventRemove(stage !== "saved" && (dirty || stage !== "form"), ({ repeat }) => {
    if (lock.current) return;
    if (stage !== "form") {
      setStage("form");
      return;
    }
    confirmChange("Discard purchase?", "The unsaved purchase details will be lost.", "Discard", () => {
      setDraft(emptyPurchaseDraft(initialDate));
      repeat();
    });
  });

  function selectSupplier(supplier: MasterRecord) {
    const change = () => {
      if (draft.supplier?.id !== supplier.id) setCreditState(null);
      setDraft(previous => ({ ...previous, supplier: { id: supplier.id, name: supplier.name },
        creditApplied: previous.supplier?.id === supplier.id ? previous.creditApplied : "0", lines: previous.supplier?.id === supplier.id ? previous.lines : [] }));
      setStage("form");
    };
    if (draft.supplier?.id !== supplier.id && draft.lines.length) {
      confirmChange("Change supplier?", "The selected products will be cleared so you can enter this supplier's purchase.", "Change supplier", change);
    } else change();
  }

  function addProduct(product: SupplierPrice) {
    try {
      const price = readSupplierPrice(product);
      if (price.supplierId !== supplierId) throw new Error("Supplier changed.");
      const line = createPurchaseLine(price);
      setDraft(previous => previous.supplier?.id !== price.supplierId || previous.lines.some(item => item.productId === line.productId) ? previous : {
        ...previous, lines: [...previous.lines, line],
      });
      setProductSelectionError(null);
    } catch {
      setProductSelectionError("Unable to load this product's supplier pricing. Refresh the list and try again.");
    }
  }

  function updateLine(productId: string, changes: Partial<PurchaseLineDraft>) {
    setDraft(previous => ({ ...previous, lines: previous.lines.map(line => line.productId === productId ? { ...line, ...changes } : line) }));
  }

  function review() {
    setShowErrors(true);
    if (validation.valid && totals) setStage("review");
  }

  async function save() {
    if (!totals || lock.current) return;
    lock.current = true; setSaving(true); setSaveError(null);
    try { setSaved(await createPurchase(draft, totals, requestId)); setStage("saved"); }
    catch (error) { setSaveError(errorMessage(error)); }
    finally { lock.current = false; setSaving(false); }
  }

  if (stage === "supplier") {
    return <>
      <Stack.Screen options={{ title: "Select supplier" }} />
      <CatalogPicker key="suppliers" api={suppliersApi} singular="supplier" plural="suppliers" selectedIds={draft.supplier ? [draft.supplier.id] : []}
        onSelect={selectSupplier} onClose={() => setStage("form")} onCreate={() => router.push("/purchases/suppliers/new")} />
    </>;
  }

  if (stage === "products") {
    return <>
      <Stack.Screen options={{ title: "Select products" }} />
      <CatalogPicker key={supplierId} api={pricedProducts} singular="product" plural="products" selectedIds={draft.lines.map(line => line.supplierPriceId)}
        details={product => `${formatMoney(product.purchasePriceMinor, product.currency)}${product.unit ? ` / ${product.unit}` : ""}`}
        selectionError={productSelectionError} multiple onSelect={addProduct} onClose={() => setStage("form")} onCreate={() => { if (supplierId) router.push({ pathname: "/purchases/supplier-pricing/[id]", params: { id: supplierId } }); }} />
    </>;
  }

  return (
    <>
      <Stack.Screen options={{ title: stage === "review" ? "Review purchase" : stage === "saved" ? "Purchase saved" : "New purchase invoice" }} />
      <ScrollView className="flex-1 bg-canvas dark:bg-canvas-dark"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-5 pt-5"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 12 }}
        contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        {stage === "saved" && saved ? (
          <>
            <FormSection title="Invoice saved"><Text className="text-xl font-semibold text-ink dark:text-ink-dark">{saved.invoiceNumber}</Text><Text className="text-base text-ink dark:text-ink-dark">Amount payable: {formatMoney(saved.payable)}</Text><Text className="text-sm text-muted dark:text-muted-dark">Supplier credit balance: {formatMoney(saved.creditBalance)}</Text></FormSection>
            <ActionButton label="View saved invoice" secondary onPress={() => { disablePrevention(); router.replace({ pathname: "/purchases/invoice/[id]", params: { id: saved.id } }); }} />
            <ActionButton label="Done" onPress={() => { disablePrevention(); router.replace("/"); }} />
          </>
        ) : stage === "review" ? (
          <>
            <FormSection title="Purchase draft">
              <Text className="text-lg font-semibold text-ink dark:text-ink-dark">{draft.supplier?.name}</Text>
              <Text className="text-sm text-muted dark:text-muted-dark">{draft.businessDate}{draft.supplierInvoiceNumber.trim() ? ` · ${draft.supplierInvoiceNumber.trim()}` : ""}</Text>
              {draft.lines.map(line => (
                <View key={line.productId} className="gap-1 border-t border-line pt-3 dark:border-line-dark">
                  <Text className="font-semibold text-ink dark:text-ink-dark">{line.productName}</Text>
                  <Text className="text-sm text-muted dark:text-muted-dark">{line.quantity} {line.unit ?? "units"} · ₹{line.unitPrice} per unit</Text>
                  <Text className="text-sm text-muted dark:text-muted-dark">Damage: {line.damagedQuantity}</Text>
                  <Text className="text-sm text-muted dark:text-muted-dark">Future damage credit: ₹{line.damageCredit}</Text>
                  <Text className="text-sm text-muted dark:text-muted-dark">LESS: {discountLabel(line)}</Text>
                </View>
              ))}
            </FormSection>
            {totals ? <InvoiceTotals totals={totals} /> : null}
            {saveError ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{saveError}</Text> : null}
            <ActionButton label="Save purchase invoice" onPress={() => void save()} busy={saving} disabled={!totals} testID="save-purchase" />
            <ActionButton label="Continue editing" secondary disabled={saving} onPress={() => setStage("form")} />
          </>
        ) : (
          <>
            <FormSection title="Invoice details">
              <BusinessDateField value={draft.businessDate} onChange={businessDate => setDraft(previous => ({ ...previous, businessDate }))}
                error={showErrors ? validation.businessDate : undefined} />
              <View className="gap-2">
                <Text className="text-sm font-semibold text-ink dark:text-ink-dark">Supplier</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Select supplier" onPress={() => setStage("supplier")} testID="choose-supplier"
                  className="min-h-14 flex-row items-center justify-between gap-3 rounded-xl border border-line bg-canvas px-4 py-3 active:opacity-75 dark:border-line-dark dark:bg-canvas-dark"
                  style={{ borderColor: showErrors && validation.supplier ? colors.danger : colors.line, borderCurve: "continuous" }}>
                  <Text className={`flex-1 text-base ${draft.supplier ? "font-semibold text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"}`}>
                    {draft.supplier?.name ?? "Select supplier"}
                  </Text>
                  <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={20} tintColor={colors.muted} />
                </Pressable>
                {showErrors && validation.supplier ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{validation.supplier}</Text> : null}
              </View>
              <FormField label="Supplier invoice number (optional)" placeholder="Enter invoice reference"
                value={draft.supplierInvoiceNumber} onChangeText={supplierInvoiceNumber => setDraft(previous => ({ ...previous, supplierInvoiceNumber }))}
                testID="supplier-invoice-number" />
            </FormSection>
            <View className="gap-3">
              <View className="flex-row items-center justify-between gap-3">
                <Text className="text-lg font-semibold text-ink dark:text-ink-dark" accessibilityRole="header">Products ({draft.lines.length})</Text>
                <ActionButton label="Add products" compact onPress={() => { setProductSelectionError(null); setStage("products"); }} disabled={!draft.supplier}
                  icon={{ ios: "plus", android: "add", web: "add" }} testID="choose-products" />
              </View>
              {!draft.lines.length ? <Text className="text-sm leading-5 text-muted dark:text-muted-dark">
                {draft.supplier ? "Select products from your catalog." : "Select a supplier to add products."}
              </Text> : null}
              {showErrors && validation.products ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{validation.products}</Text> : null}
              {draft.lines.map(line => <PurchaseLineEditor key={line.productId} line={line}
                errors={showErrors ? validation.lines[line.productId] : undefined}
                onChange={changes => updateLine(line.productId, changes)}
                onRemove={() => setDraft(previous => ({ ...previous, lines: previous.lines.filter(item => item.productId !== line.productId) }))} />)}
            </View>
            {draft.supplier ? <FormSection title="Supplier credit">
              <Text className="text-base font-semibold text-ink dark:text-ink-dark">Available prior credit: {balance === null ? "Loading…" : formatMoney(balance)}</Text>
              {balanceError ? <><Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{balanceError}</Text><ActionButton label="Retry balance" secondary onPress={() => setBalanceReload(value => value + 1)} /></> : null}
              <FormField label="Credit to apply (₹)" value={draft.creditApplied} keyboardType="decimal-pad" onChangeText={creditApplied => setDraft(previous => ({ ...previous, creditApplied }))} testID="credit-applied" />
            </FormSection> : null}
            {totals ? <InvoiceTotals totals={totals} /> : null}
            {showErrors && totalsError ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{totalsError}</Text> : null}
            <ActionButton label="Review purchase" onPress={review} testID="review-purchase" />
          </>
        )}
      </ScrollView>
    </>
  );
}

function InvoiceTotals({ totals }: { totals: ReturnType<typeof purchaseTotals> }) {
  const rows = [["Gross purchase", totals.gross], ["Company LESS", totals.discount], ["Invoice total", totals.net], ["Prior credit applied", totals.applied], ["New damage credit", totals.earned], ["Supplier credit after invoice", totals.balanceAfter]] as const;
  return <FormSection title="Purchase summary">
    {rows.map(([label, value]) => <View key={label} className="flex-row justify-between gap-3"><Text className="flex-1 text-sm text-muted dark:text-muted-dark">{label}</Text><Text className="font-semibold text-ink dark:text-ink-dark">{formatMoney(value)}</Text></View>)}
    <View className="flex-row justify-between border-t border-line pt-3 dark:border-line-dark"><Text className="font-semibold text-ink dark:text-ink-dark">Amount payable</Text><Text className="text-lg font-bold text-accent dark:text-accent-dark">{formatMoney(totals.payable)}</Text></View>
  </FormSection>;
}
