import { Host, Picker } from "@expo/ui";
import { router, usePreventRemove } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useRef, useState } from "react";
import { Alert, FlatList, Pressable, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { ActiveField } from "@/components/ui/active-field";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import { IconTile } from "@/components/ui/icon-tile";
import { StatePanel } from "@/components/ui/state-panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { FormFrame } from "@/features/master-data/form-frame";
import { useMasterList } from "@/features/master-data/use-master-list";
import { productsApi, type Product } from "@/features/products/api";
import type { DiscountMode } from "@/features/products/form";
import { errorMessage } from "@/services/api";
import { newRecordId } from "@/services/save-confirmation";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney, moneyInput, parseMoneyMinor } from "@/utils/money";
import { cratePriceMinor } from "@/utils/quantity";
import { CatalogPicker } from "./catalog-picker";
import { parsePurchaseDiscount } from "./draft";
import { pricesForSupplier, supplierPricesApi, type SupplierPrice } from "./supplier-pricing-api";

type Editor = { id?: string; version?: number; clientId?: string; productId: string; name: string; piecesPerCrate: number | null; price: string; discountMode: DiscountMode; discountValue: string; active: boolean };

function fromProduct(product: Product): Editor {
  const discount = product.defaultLess;
  return {
    clientId: newRecordId(),
    productId: product.id,
    name: product.name,
    piecesPerCrate: product.piecesPerCrate,
    price: moneyInput(product.defaultPurchasePriceMinor),
    discountMode: discount?.type ?? "unset",
    discountValue: discount?.type === "percentage" ? discount.percentage : discount?.type === "perUnit" || discount?.type === "fixedLine" ? moneyInput(discount.amountMinor) : "",
    active: true,
  };
}

function fromPrice(price: SupplierPrice): Editor {
  const discount = price.less;
  return {
    id: price.id,
    version: price.version,
    productId: price.productId,
    name: price.productName,
    piecesPerCrate: price.piecesPerCrate,
    price: moneyInput(price.purchasePriceMinor),
    discountMode: discount.type,
    discountValue: discount.type === "percentage" ? discount.percentage : discount.type === "perUnit" || discount.type === "fixedLine" ? moneyInput(discount.amountMinor) : "",
    active: price.active,
  };
}

export function SupplierPricingScreen({ supplierId }: { supplierId: string }) {
  const api = useMemo(() => pricesForSupplier(supplierId), [supplierId]);
  const list = useMasterList(api);
  const colors = usePalette();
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
    if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
      if (window.confirm("Discard supplier pricing changes?")) discard();
    } else {
      Alert.alert("Discard pricing?", "Unsaved pricing changes will be lost.", [
        { text: "Cancel" },
        { text: "Discard", style: "destructive", onPress: discard },
      ]);
    }
  });

  async function save() {
    if (!editor || lock.current) return;
    const price = parseMoneyMinor(editor.price);
    const less = parsePurchaseDiscount(editor);
    if (price === null || !less) { setError("Enter a valid purchase price and explicit LESS."); return; }
    lock.current = true;
    setSaving(true);
    setError(null);
    try {
      const fields = { purchasePriceMinor: price, less, active: editor.active };
      if (editor.id) await supplierPricesApi.update(editor.id, fields, editor.version);
      else await supplierPricesApi.create({ ...fields, supplierId, productId: editor.productId }, editor.clientId);
      setEditor(null);
      list.refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  if (choosing) {
    return (
      <CatalogPicker
        api={productsApi}
        singular="product"
        plural="products"
        selectedIds={[]}
        details={product =>
          product.piecesPerCrate !== null
            ? `Default: ${formatMoney(product.defaultPurchasePriceMinor, product.currency)} / pc · ${product.piecesPerCrate} pcs/crate`
            : `${formatMoney(product.defaultPurchasePriceMinor, product.currency)}${product.unit ? ` / ${product.unit}` : ""}`
        }
        onSelect={product => { setEditor(fromProduct(product)); setChoosing(false); setError(null); }}
        onClose={() => setChoosing(false)}
        onCreate={() => router.push("/purchases/products/new")}
      />
    );
  }

  if (editor) {
    const parsedPriceMinor = parseMoneyMinor(editor.price);
    const crateTotalMinor = editor.piecesPerCrate !== null && parsedPriceMinor !== null
      ? cratePriceMinor(parsedPriceMinor, editor.piecesPerCrate)
      : null;
    return (
      <FormFrame
        label="Save supplier pricing"
        saving={saving}
        error={error}
        onSave={() => void save()}
        onCancel={() => setEditor(null)}
      >
        <FormSection title={editor.name}>
          <FormField
            label={editor.piecesPerCrate !== null ? "Supplier purchase price per piece (₹)" : "Supplier purchase price (₹)"}
            hint={crateTotalMinor !== null ? `${formatMoney(crateTotalMinor)} per crate (${editor.piecesPerCrate} pcs)` : undefined}
            value={editor.price}
            keyboardType="decimal-pad"
            onChangeText={price => setEditor(previous => previous && ({ ...previous, price }))}
          />
          <View className="gap-2">
            <Text className="text-body font-semibold text-ink dark:text-ink-dark">Company LESS</Text>
            <View
              className="rounded-xl border border-line bg-canvas px-4 py-2 dark:border-line-dark dark:bg-canvas-dark"
              style={{ borderCurve: "continuous" }}
            >
              <Host matchContents={{ vertical: true }} style={{ width: "100%" }}>
                <Picker<DiscountMode>
                  selectedValue={editor.discountMode}
                  onValueChange={discountMode => setEditor(previous => previous && ({ ...previous, discountMode, discountValue: "" }))}
                >
                  <Picker.Item label="Choose LESS" value="unset" />
                  <Picker.Item label="No discount" value="none" />
                  <Picker.Item label="Percentage (%)" value="percentage" />
                  <Picker.Item label="Fixed per unit (₹)" value="perUnit" />
                  <Picker.Item label="Fixed per line (₹)" value="fixedLine" />
                </Picker>
              </Host>
            </View>
          </View>
          {editor.discountMode !== "none" && editor.discountMode !== "unset" ? (
            <FormField
              label="LESS value"
              value={editor.discountValue}
              keyboardType="decimal-pad"
              onChangeText={discountValue => setEditor(previous => previous && ({ ...previous, discountValue }))}
            />
          ) : null}
        </FormSection>
        <ActiveField
          active={editor.active}
          onChange={active => setEditor(previous => previous && ({ ...previous, active }))}
          disabled={saving}
        />
      </FormFrame>
    );
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <FlatList
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-4 px-4 pb-6 pt-4 sm:px-6"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        data={results?.data ?? []}
        keyExtractor={item => item.id}
        ListHeaderComponent={(
          <View className="pb-2">
            <FormField
              accessibilityLabel="Search supplier products"
              placeholder="Search assigned products…"
              value={list.search}
              onChangeText={list.setSearch}
              leadingIcon={{ ios: "magnifyingglass", android: "search", web: "search" }}
              clearable
              onClear={() => list.setSearch("")}
            />
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => { setEditor(fromPrice(item)); setError(null); }}
            accessibilityRole="button"
            className="flex-row items-center gap-4 rounded-2xl border border-line bg-panel p-4 active:bg-surface dark:border-line-dark dark:bg-panel-dark dark:active:bg-surface-dark"
            style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
          >
            <IconTile
              icon={{ ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" }}
              tone="violet"
              size="sm"
            />
            <View className="min-w-0 flex-1 gap-1">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="flex-shrink text-body font-semibold text-ink dark:text-ink-dark">
                  {item.productName}
                </Text>
                <StatusBadge
                  label={item.active ? "Active" : "Inactive"}
                  tone={item.active ? "accent" : "neutral"}
                  dot
                />
              </View>
              <Text className="text-body font-semibold text-accent dark:text-accent-dark" style={tabularNums}>
                {formatMoney(item.purchasePriceMinor)}
                {item.piecesPerCrate !== null ? ` / pc · ${item.piecesPerCrate} pcs/crate` : ""}
              </Text>
            </View>
            <SymbolView
              name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
              size={14}
              tintColor={colors.muted}
            />
          </Pressable>
        )}
        ListEmptyComponent={
          list.state.kind === "loading" ? (
            <StatePanel kind="loading" title="Loading supplier pricing…" />
          ) : list.state.kind === "error" ? (
            <StatePanel
              kind="error"
              title="Unable to load pricing"
              message={list.state.message}
              actionLabel="Try again"
              onAction={list.refresh}
            />
          ) : (
            <StatePanel
              title="No supplier products"
              message="Assign a catalog product and set its supplier purchase price and LESS."
              icon={{ ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" }}
              tone="violet"
              actionLabel="Assign product"
              onAction={() => setChoosing(true)}
            />
          )
        }
        ListFooterComponent={
          results && results.pagination.totalPages > 1 ? (
            <View className="flex-row items-center justify-between gap-4 pt-2">
              <ActionButton
                label="Previous"
                secondary
                compact
                disabled={list.page <= 1}
                onPress={() => list.setPage(page => page - 1)}
              />
              <Text className="text-meta font-semibold text-muted dark:text-muted-dark" style={tabularNums}>
                Page {list.page} of {results.pagination.totalPages}
              </Text>
              <ActionButton
                label="Next"
                secondary
                compact
                disabled={list.page >= results.pagination.totalPages}
                onPress={() => list.setPage(page => page + 1)}
              />
            </View>
          ) : undefined
        }
      />

      <BottomActionBar>
        <ActionButton
          label="Assign product"
          icon={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }}
          onPress={() => setChoosing(true)}
        />
      </BottomActionBar>
    </View>
  );
}
