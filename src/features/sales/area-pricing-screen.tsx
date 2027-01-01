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
import { CatalogPicker } from "@/features/purchases/catalog-picker";
import { errorMessage } from "@/services/api";
import { newRecordId } from "@/services/save-confirmation";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney, moneyInput, parseMoneyMinor } from "@/utils/money";
import { cratePriceMinor, formatPriceUnitLabel, isCrateUnit } from "@/utils/quantity";
import { areaPricesApi, pricesForArea, type AreaPrice } from "./area-pricing-api";

type Editor = {
  id?: string;
  version?: number;
  clientId?: string;
  productId: string;
  name: string;
  unit: string | null;
  piecesPerCrate: number | null;
  currency: string;
  price: string;
  active: boolean;
};

function fromProduct(product: Product): Editor {
  return {
    clientId: newRecordId(),
    productId: product.id,
    name: product.name,
    unit: product.unit,
    piecesPerCrate: product.piecesPerCrate,
    currency: product.currency,
    price: moneyInput(product.defaultSalePriceMinor),
    active: true,
  };
}

function fromPrice(price: AreaPrice): Editor {
  return {
    id: price.id,
    version: price.version,
    productId: price.productId,
    name: price.productName,
    unit: price.unit,
    piecesPerCrate: price.piecesPerCrate,
    currency: price.currency,
    price: moneyInput(price.salePriceMinor),
    active: price.active,
  };
}

export function AreaPricingScreen({ areaId }: { areaId: string }) {
  const api = useMemo(() => pricesForArea(areaId), [areaId]);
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
      if (window.confirm("Discard area pricing changes?")) discard();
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
    if (price === null) {
      setError("Enter a valid selling price with up to two decimal places.");
      return;
    }
    lock.current = true;
    setSaving(true);
    setError(null);
    try {
      const fields = { salePriceMinor: price, active: editor.active };
      if (editor.id) await areaPricesApi.update(editor.id, fields, editor.version);
      else await areaPricesApi.create({ ...fields, areaId, productId: editor.productId }, editor.clientId);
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
            ? `Default sale: ${formatMoney(product.defaultSalePriceMinor, product.currency)} / pc · ${product.piecesPerCrate} pcs/crate`
            : `Default sale: ${formatMoney(product.defaultSalePriceMinor, product.currency)}${product.unit ? ` / ${formatPriceUnitLabel(product.unit, product.piecesPerCrate)}` : ""}`
        }
        onSelect={product => {
          setEditor(fromProduct(product));
          setChoosing(false);
          setError(null);
        }}
        onClose={() => setChoosing(false)}
        onCreate={() => router.push("/purchases/products/new")}
      />
    );
  }

  if (editor) {
    const isCrate = editor.piecesPerCrate !== null || isCrateUnit(editor.unit);
    const parsedPriceMinor = parseMoneyMinor(editor.price);
    const crateTotalMinor = editor.piecesPerCrate !== null && parsedPriceMinor !== null
      ? cratePriceMinor(parsedPriceMinor, editor.piecesPerCrate)
      : null;
    const priceUnitLabel = editor.unit ? formatPriceUnitLabel(editor.unit, editor.piecesPerCrate) : null;
    return (
      <FormFrame
        label="Save area price"
        saving={saving}
        error={error}
        onSave={() => void save()}
        onCancel={() => setEditor(null)}
      >
        <FormSection title={editor.name}>
          <FormField
            label={isCrate ? "Area selling price per piece (₹)" : `Area selling price (₹)${priceUnitLabel ? ` / ${priceUnitLabel}` : ""}`}
            hint={
              crateTotalMinor !== null
                ? `${formatMoney(crateTotalMinor, editor.currency)} per crate (${editor.piecesPerCrate} ${editor.piecesPerCrate === 1 ? "pc" : "pcs"})`
                : isCrate
                  ? "Amount per individual piece."
                  : undefined
            }
            value={editor.price}
            placeholder="0.00"
            keyboardType="decimal-pad"
            editable={!saving}
            onChangeText={price => {
              setEditor(previous => previous && ({ ...previous, price }));
              setError(null);
            }}
            testID="area-sale-price"
          />
          <Text className="text-meta text-muted dark:text-muted-dark">
            Overrides the product&apos;s default sale price for future dispatches in this area. Saved invoices keep their recorded prices.
          </Text>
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
        refreshing={list.refreshing && !!results}
        onRefresh={list.refresh}
        ListHeaderComponent={(
          <View className="pb-2">
            <FormField
              accessibilityLabel="Search area products"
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
              tone="cobalt"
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
                {formatMoney(item.salePriceMinor, item.currency)}
                {item.piecesPerCrate !== null
                  ? ` / pc · ${item.piecesPerCrate} pcs/crate`
                  : item.unit
                    ? ` / ${formatPriceUnitLabel(item.unit, item.piecesPerCrate)}`
                    : ""}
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
            <StatePanel kind="loading" title="Loading area pricing…" />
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
              title="No area prices set"
              message="Assign a catalog product to override its selling price for this area. Products without an area price use their default sale price."
              icon={{ ios: "map.fill", android: "location_on", web: "location_on" }}
              tone="cobalt"
              actionLabel="Assign product price"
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
          label="Assign product price"
          icon={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }}
          onPress={() => setChoosing(true)}
        />
      </BottomActionBar>
    </View>
  );
}
