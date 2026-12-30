import { Host, Picker } from "@expo/ui";
import { router, usePreventRemove } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Alert, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import { ActiveField } from "@/components/ui/active-field";
import { StatePanel } from "@/components/ui/state-panel";
import { FormFrame } from "@/features/master-data/form-frame";
import { useMasterList } from "@/features/master-data/use-master-list";
import { productsApi, type Product } from "@/features/products/api";
import type { DiscountMode } from "@/features/products/form";
import { errorMessage } from "@/services/api";
import { formatMoney, moneyInput, parseMoneyMinor } from "@/utils/money";
import { CatalogPicker } from "./catalog-picker";
import { parsePurchaseDiscount } from "./draft";
import { pricesForSupplier, supplierPricesApi, type SupplierPrice } from "./supplier-pricing-api";

type Editor = { id?: string; productId: string; name: string; price: string; discountMode: DiscountMode; discountValue: string; active: boolean };

function fromProduct(product: Product): Editor {
  const discount = product.defaultLess;
  return { productId: product.id, name: product.name, price: moneyInput(product.defaultPurchasePriceMinor), discountMode: discount?.type ?? "unset", discountValue: discount?.type === "percentage" ? discount.percentage : discount?.type === "perUnit" || discount?.type === "fixedLine" ? moneyInput(discount.amountMinor) : "", active: true };
}

function fromPrice(price: SupplierPrice): Editor {
  const discount = price.less;
  return { id: price.id, productId: price.productId, name: price.productName, price: moneyInput(price.purchasePriceMinor), discountMode: discount.type, discountValue: discount.type === "percentage" ? discount.percentage : discount.type === "perUnit" || discount.type === "fixedLine" ? moneyInput(discount.amountMinor) : "", active: price.active };
}

export function SupplierPricingScreen({ supplierId }: { supplierId: string }) {
  const api = useMemo(() => pricesForSupplier(supplierId), [supplierId]);
  const list = useMasterList(api);
  const insets = useSafeAreaInsets();
  const [choosing, setChoosing] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const results = list.state.kind === "ready" ? list.state.page : null;

  usePreventRemove(choosing || !!editor, ({ repeat }) => {
    if (choosing) { setChoosing(false); return; }
    if (lock.current) return;
    const discard = () => { setEditor(null); repeat(); };
    if (process.env.EXPO_OS === "web" && typeof window !== "undefined") { if (window.confirm("Discard supplier pricing changes?")) discard(); }
    else Alert.alert("Discard pricing?", "Unsaved pricing changes will be lost.", [{ text: "Cancel" }, { text: "Discard", style: "destructive", onPress: discard }]);
  });

  async function save() {
    if (!editor || lock.current) return;
    const price = parseMoneyMinor(editor.price);
    const less = parsePurchaseDiscount(editor);
    if (price === null || !less) { setError("Enter a valid purchase price and explicit LESS."); return; }
    lock.current = true; setSaving(true); setError(null);
    try {
      const fields = { purchasePriceMinor: price, less, active: editor.active };
      if (editor.id) await supplierPricesApi.update(editor.id, fields);
      else await supplierPricesApi.create({ ...fields, supplierId, productId: editor.productId });
      setEditor(null); list.refresh();
    } catch (failure) { setError(errorMessage(failure)); } finally { lock.current = false; setSaving(false); }
  }

  if (choosing) return <CatalogPicker api={productsApi} singular="product" plural="products" selectedIds={[]}
    onSelect={product => { setEditor(fromProduct(product)); setChoosing(false); setError(null); }} onClose={() => setChoosing(false)}
    onCreate={() => router.push("/purchases/products/new")} />;

  if (editor) return <FormFrame label="Save supplier pricing" saving={saving} error={error} onSave={() => void save()} onCancel={() => setEditor(null)}>
    <FormSection title={editor.name}>
      <FormField label="Supplier purchase price (₹)" value={editor.price} keyboardType="decimal-pad" onChangeText={price => setEditor(previous => previous && ({ ...previous, price }))} />
      <Text className="text-sm font-semibold text-ink dark:text-ink-dark">Company LESS</Text>
      <Host matchContents={{ vertical: true }} style={{ width: "100%" }}>
        <Picker<DiscountMode> selectedValue={editor.discountMode} onValueChange={discountMode => setEditor(previous => previous && ({ ...previous, discountMode, discountValue: "" }))}>
          <Picker.Item label="Choose LESS" value="unset" /><Picker.Item label="No discount" value="none" />
          <Picker.Item label="Percentage (%)" value="percentage" /><Picker.Item label="Fixed per unit (₹)" value="perUnit" /><Picker.Item label="Fixed per line (₹)" value="fixedLine" />
        </Picker>
      </Host>
      {editor.discountMode !== "none" && editor.discountMode !== "unset" ? <FormField label="LESS value" value={editor.discountValue} keyboardType="decimal-pad" onChangeText={discountValue => setEditor(previous => previous && ({ ...previous, discountValue }))} /> : null}
      <ActiveField active={editor.active} onChange={active => setEditor(previous => previous && ({ ...previous, active }))} disabled={saving} />
    </FormSection>
  </FormFrame>;

  return <FlatList className="flex-1 bg-canvas dark:bg-canvas-dark" contentContainerClassName="w-full max-w-2xl self-center gap-3 px-5 pt-5"
    contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) }} keyboardShouldPersistTaps="handled" data={results?.data ?? []} keyExtractor={item => item.id}
    ListHeaderComponent={<View className="gap-3 pb-3"><ActionButton label="Assign product" onPress={() => setChoosing(true)} /><FormField label="Search products" value={list.search} onChangeText={list.setSearch} /></View>}
    renderItem={({ item }) => <Pressable onPress={() => { setEditor(fromPrice(item)); setError(null); }} accessibilityRole="button" className="gap-2 rounded-xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"><Text className="text-base font-semibold text-ink dark:text-ink-dark">{item.productName}</Text><Text className="text-sm text-muted dark:text-muted-dark">{formatMoney(item.purchasePriceMinor)} · {item.active ? "Active" : "Inactive"}</Text></Pressable>}
    ListEmptyComponent={list.state.kind === "loading" ? <StatePanel kind="loading" title="Loading supplier pricing…" /> : list.state.kind === "error" ? <StatePanel kind="error" title="Unable to load pricing" message={list.state.message} actionLabel="Try again" onAction={list.refresh} /> : <StatePanel title="No supplier products" message="Assign a catalog product and enter its purchase terms." />}
    ListFooterComponent={results && results.pagination.totalPages > 1 ? <View className="flex-row justify-between gap-3 py-3"><ActionButton label="Previous" secondary compact disabled={list.page <= 1} onPress={() => list.setPage(page => page - 1)} /><ActionButton label="Next" secondary compact disabled={list.page >= results.pagination.totalPages} onPress={() => list.setPage(page => page + 1)} /></View> : undefined} />;
}
