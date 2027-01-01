import { Link, router, Stack, useFocusEffect } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { FormField } from "@/components/ui/form-field";
import { IconTile } from "@/components/ui/icon-tile";
import { StatePanel } from "@/components/ui/state-panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { productsApi } from "@/features/products/api";
import {
  currentBusinessDate,
  formatBusinessDate,
  isBusinessDate,
  shiftBusinessDate,
} from "@/features/purchases/business-date";
import { BusinessDateField } from "@/features/purchases/business-date-field";
import { CatalogPicker } from "@/features/purchases/catalog-picker";
import {
  listPurchases,
  type PurchaseListFilters,
  type PurchaseStatus,
} from "@/features/purchases/purchase-api";
import { suppliersApi } from "@/features/suppliers/api";
import { errorMessage, invalidateScreenReads } from "@/services/api";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";

type NamedRef = { id: string; name: string };

const statusTabs: { label: string; value: "all" | PurchaseStatus }[] = [
  { label: "All", value: "all" },
  { label: "Finalized", value: "finalized" },
  { label: "Cancelled", value: "cancelled" },
];

export default function PurchaseHistory() {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<"all" | PurchaseStatus>("all");
  const [invoiceQuery, setInvoiceQuery] = useState("");
  const [debouncedInvoice, setDebouncedInvoice] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [supplier, setSupplier] = useState<NamedRef | null>(null);
  const [product, setProduct] = useState<NamedRef | null>(null);

  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStart, setDraftStart] = useState("");
  const [draftEnd, setDraftEnd] = useState("");
  const [draftSupplier, setDraftSupplier] = useState<NamedRef | null>(null);
  const [draftProduct, setDraftProduct] = useState<NamedRef | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<"supplier" | "product" | null>(null);

  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [response, setResponse] = useState<{
    key: string;
    result: Awaited<ReturnType<typeof listPurchases>>;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedInvoice(invoiceQuery.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [invoiceQuery]);

  const queryFilters: PurchaseListFilters = {
    status,
    ...(debouncedInvoice ? { invoiceNumber: debouncedInvoice } : {}),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...(supplier ? { supplierId: supplier.id } : {}),
    ...(product ? { productId: product.id } : {}),
  };
  const queryKey = JSON.stringify({ page, ...queryFilters });
  const result = response?.key === queryKey ? response.result : null;

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setError(null);
    setRefreshing(true);
    listPurchases(page, queryFilters, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) {
          setResponse({ key: queryKey, result: value });
          setError(null);
        }
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      })
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });
    return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- queryKey captures all filter state.
  }, [queryKey, reload]));

  function refresh() {
    invalidateScreenReads();
    setReload(value => value + 1);
  }

  const advancedFilterCount =
    (startDate || endDate ? 1 : 0) + (supplier ? 1 : 0) + (product ? 1 : 0);
  const hasAnyFilter = status !== "all" || !!debouncedInvoice || advancedFilterCount > 0;

  function openFilters() {
    setDraftStart(startDate);
    setDraftEnd(endDate);
    setDraftSupplier(supplier);
    setDraftProduct(product);
    setFilterError(null);
    setFilterOpen(true);
  }

  function applyFilters() {
    const s = draftStart.trim();
    const e = draftEnd.trim();
    if (s && !isBusinessDate(s)) {
      setFilterError("Enter a valid start date (YYYY-MM-DD).");
      return;
    }
    if (e && !isBusinessDate(e)) {
      setFilterError("Enter a valid end date (YYYY-MM-DD).");
      return;
    }
    if (s && e && s > e) {
      setFilterError("Start date cannot be after end date.");
      return;
    }
    setStartDate(s);
    setEndDate(e);
    setSupplier(draftSupplier);
    setProduct(draftProduct);
    setPage(1);
    setFilterOpen(false);
    setFilterError(null);
  }

  function clearAllFilters() {
    setStatus("all");
    setInvoiceQuery("");
    setDebouncedInvoice("");
    setStartDate("");
    setEndDate("");
    setSupplier(null);
    setProduct(null);
    setPage(1);
  }

  function setPreset(kind: "today" | "week" | "month" | "clear") {
    const today = currentBusinessDate();
    if (kind === "today") {
      setDraftStart(today);
      setDraftEnd(today);
    } else if (kind === "week") {
      setDraftStart(shiftBusinessDate(today, -6));
      setDraftEnd(today);
    } else if (kind === "month") {
      setDraftStart(`${today.slice(0, 7)}-01`);
      setDraftEnd(today);
    } else {
      setDraftStart("");
      setDraftEnd("");
    }
    setFilterError(null);
  }

  if (pickerTarget === "supplier") {
    return (
      <>
        <Stack.Screen options={{ title: "Filter by supplier" }} />
        <CatalogPicker
          key="filter-supplier"
          api={suppliersApi}
          singular="supplier"
          plural="suppliers"
          status="all"
          selectedIds={draftSupplier ? [draftSupplier.id] : []}
          onSelect={record => {
            setDraftSupplier({ id: record.id, name: record.name });
            setPickerTarget(null);
            setFilterOpen(true);
          }}
          onClose={() => {
            setPickerTarget(null);
            setFilterOpen(true);
          }}
          closeLabel="Back to filters"
        />
      </>
    );
  }

  if (pickerTarget === "product") {
    return (
      <>
        <Stack.Screen options={{ title: "Filter by product" }} />
        <CatalogPicker
          key="filter-product"
          api={productsApi}
          singular="product"
          plural="products"
          status="all"
          selectedIds={draftProduct ? [draftProduct.id] : []}
          onSelect={record => {
            setDraftProduct({ id: record.id, name: record.name });
            setPickerTarget(null);
            setFilterOpen(true);
          }}
          onClose={() => {
            setPickerTarget(null);
            setFilterOpen(true);
          }}
          closeLabel="Back to filters"
        />
      </>
    );
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <FlatList
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-4 px-4 pb-6 pt-4 sm:px-6"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        data={result?.data ?? []}
        keyExtractor={item => item.id}
        refreshing={refreshing && !!result}
        onRefresh={refresh}
        ListHeaderComponent={(
          <View className="gap-4 pb-2">
            <FormField
              accessibilityLabel="Search by invoice number"
              placeholder="Search invoice number…"
              value={invoiceQuery}
              onChangeText={setInvoiceQuery}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="search"
              leadingIcon={{ ios: "magnifyingglass", android: "search", web: "search" }}
              clearable
              onClear={() => setInvoiceQuery("")}
              testID="purchase-invoice-search"
            />

            <View className="flex-row items-center gap-2">
              <View
                className="flex-1 flex-row gap-1 rounded-2xl bg-surface p-1 dark:bg-surface-dark"
                style={{ borderCurve: "continuous" }}
              >
                {statusTabs.map(tab => {
                  const active = status === tab.value;
                  return (
                    <Pressable
                      key={tab.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => { setStatus(tab.value); setPage(1); }}
                      className={`min-h-11 flex-1 items-center justify-center rounded-xl px-1 active:opacity-80 ${
                        active ? "bg-panel dark:bg-panel-dark" : ""
                      }`}
                      style={active ? { borderCurve: "continuous", boxShadow: colors.shadows.pill } : { borderCurve: "continuous" }}
                    >
                      <Text
                        className={`text-meta font-semibold ${
                          active ? "text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                        }`}
                        numberOfLines={1}
                      >
                        {tab.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  advancedFilterCount > 0
                    ? `Filters, ${advancedFilterCount} active`
                    : "Open purchase filters"
                }
                onPress={openFilters}
                testID="open-purchase-filters"
                className={`min-h-12 flex-row items-center gap-2 rounded-2xl border px-4 active:opacity-80 ${
                  advancedFilterCount > 0
                    ? "border-accentborder bg-accenttint dark:border-accentborder-dark dark:bg-accenttint-dark"
                    : "border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
                }`}
                style={{ borderCurve: "continuous" }}
              >
                <SymbolView
                  name={{ ios: "line.3.horizontal.decrease.circle", android: "filter_list", web: "filter_list" }}
                  size={18}
                  tintColor={advancedFilterCount > 0 ? colors.accent : colors.ink}
                />
                <Text
                  className={`text-meta font-semibold ${
                    advancedFilterCount > 0 ? "text-accent dark:text-accent-dark" : "text-ink dark:text-ink-dark"
                  }`}
                >
                  {advancedFilterCount > 0 ? `Filters (${advancedFilterCount})` : "Filters"}
                </Text>
              </Pressable>
            </View>

            {advancedFilterCount > 0 ? (
              <View className="flex-row flex-wrap items-center gap-2">
                {startDate || endDate ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove date filter"
                    onPress={() => { setStartDate(""); setEndDate(""); setPage(1); }}
                    className="flex-row items-center gap-1 rounded-full bg-cobaltsoft px-3 py-1.5 dark:bg-cobaltsoft-dark"
                  >
                    <Text className="text-meta font-semibold text-cobalt dark:text-cobalt-dark" style={tabularNums}>
                      {startDate && endDate
                        ? startDate === endDate
                          ? formatBusinessDate(startDate)
                          : `${formatBusinessDate(startDate)} – ${formatBusinessDate(endDate)}`
                        : startDate
                          ? `From ${formatBusinessDate(startDate)}`
                          : `Until ${formatBusinessDate(endDate)}`} ×
                    </Text>
                  </Pressable>
                ) : null}
                {supplier ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove supplier filter"
                    onPress={() => { setSupplier(null); setPage(1); }}
                    className="flex-row items-center gap-1 rounded-full bg-cobaltsoft px-3 py-1.5 dark:bg-cobaltsoft-dark"
                  >
                    <Text className="text-meta font-semibold text-cobalt dark:text-cobalt-dark">
                      {supplier.name} ×
                    </Text>
                  </Pressable>
                ) : null}
                {product ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove product filter"
                    onPress={() => { setProduct(null); setPage(1); }}
                    className="flex-row items-center gap-1 rounded-full bg-cobaltsoft px-3 py-1.5 dark:bg-cobaltsoft-dark"
                  >
                    <Text className="text-meta font-semibold text-cobalt dark:text-cobalt-dark">
                      {product.name} ×
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable accessibilityRole="button" onPress={clearAllFilters} className="px-2 py-1">
                  <Text className="text-meta font-semibold text-muted dark:text-muted-dark">Clear all</Text>
                </Pressable>
              </View>
            ) : null}

            {result && error ? (
              <View
                className="gap-4 rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
                style={{ borderCurve: "continuous" }}
              >
                <Text accessibilityRole="alert" className="text-meta text-danger dark:text-danger-dark">
                  Showing last loaded purchases. {error}
                </Text>
                <ActionButton label="Try again" secondary compact onPress={refresh} />
              </View>
            ) : null}
          </View>
        )}
        renderItem={({ item }) => {
          const displayNumber = item.supplierInvoiceNumber ?? item.invoiceNumber;
          const isCancelled = item.status === "cancelled";
          const isDraft = item.payableMinor === null;
          const isPaid = !isCancelled && !isDraft && item.outstandingMinor === 0;
          const isPartial =
            !isCancelled &&
            !isDraft &&
            item.outstandingMinor !== null &&
            item.outstandingMinor > 0 &&
            item.paidMinor > 0;

          return (
            <Link href={{ pathname: "/purchases/invoice/[id]", params: { id: item.id } }} asChild>
              <Pressable
                accessibilityRole="link"
                className="gap-4 rounded-2xl border border-line bg-panel p-4 active:bg-surface dark:border-line-dark dark:bg-panel-dark dark:active:bg-surface-dark"
                style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
              >
                <View className="flex-row items-center gap-4">
                  <IconTile
                    icon={{
                      ios: isCancelled ? "xmark.circle.fill" : "doc.text.fill",
                      android: isCancelled ? "cancel" : "receipt_long",
                      web: isCancelled ? "cancel" : "receipt_long",
                    }}
                    tone={isCancelled ? "rose" : isPaid ? "emerald" : isDraft ? "sky" : "cobalt"}
                    size="sm"
                  />
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body font-bold text-ink dark:text-ink-dark" numberOfLines={1}>
                      {displayNumber}
                    </Text>
                    <Text className="text-meta text-muted dark:text-muted-dark" numberOfLines={1}>
                      {item.supplierName}
                    </Text>
                  </View>
                  <View className="items-end gap-1">
                    <Text
                      className={`text-body font-bold tracking-tight ${
                        isCancelled
                          ? "text-muted line-through dark:text-muted-dark"
                          : isDraft
                            ? "text-muted dark:text-muted-dark"
                            : "text-ink dark:text-ink-dark"
                      }`}
                      style={tabularNums}
                    >
                      {isDraft ? "Draft" : formatMoney(item.payableMinor!)}
                    </Text>
                    {isCancelled ? (
                      <StatusBadge label="Cancelled" tone="danger" dot />
                    ) : !isDraft && item.outstandingMinor !== null ? (
                      <StatusBadge
                        label={
                          isPaid
                            ? "Paid"
                            : isPartial
                              ? `Due ${formatMoney(item.outstandingMinor)}`
                              : "Unpaid"
                        }
                        tone={isPaid ? "accent" : "warning"}
                        dot
                        tabular
                      />
                    ) : isDraft ? (
                      <StatusBadge label="Draft" tone="cobalt" />
                    ) : null}
                  </View>
                </View>

                <View className="flex-row items-center justify-between gap-2 border-t border-line pt-4 dark:border-line-dark">
                  <Text className="min-w-0 flex-1 text-meta text-muted dark:text-muted-dark" numberOfLines={1} style={tabularNums}>
                    {formatBusinessDate(item.businessDate)}
                    {item.supplierInvoiceNumber ? ` · ${item.invoiceNumber}` : ""}
                    {` · ${item.supplierCount} ${item.supplierCount === 1 ? "supplier" : "suppliers"}`}
                  </Text>
                  <SymbolView
                    name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                    size={14}
                    tintColor={colors.muted}
                  />
                </View>
              </Pressable>
            </Link>
          );
        }}
        ListEmptyComponent={
          !result && error ? (
            <StatePanel
              kind="error"
              title="Unable to load purchases"
              message={error}
              actionLabel="Try again"
              onAction={refresh}
            />
          ) : result ? (
            <StatePanel
              title={hasAnyFilter ? "No matching purchases" : "No purchases yet"}
              message={
                hasAnyFilter
                  ? "Try adjusting your date range, supplier, product, or invoice number filters."
                  : "Create your first purchase invoice to track supplier bills and payment balances."
              }
              icon={{ ios: "doc.text.fill", android: "receipt_long", web: "receipt_long" }}
              tone="cobalt"
              actionLabel={hasAnyFilter ? "Clear filters" : "New purchase invoice"}
              onAction={() => (hasAnyFilter ? clearAllFilters() : router.push("/purchases/new"))}
            />
          ) : (
            <StatePanel kind="loading" title="Loading purchases…" />
          )
        }
        ListFooterComponent={
          result && result.totalPages > 1 ? (
            <View className="flex-row items-center justify-between gap-4 pt-2">
              <ActionButton
                label="Previous"
                secondary
                compact
                disabled={page <= 1 || refreshing}
                onPress={() => setPage(value => value - 1)}
              />
              <Text className="text-meta font-semibold text-muted dark:text-muted-dark" style={tabularNums}>
                Page {page} of {result.totalPages}
              </Text>
              <ActionButton
                label="Next"
                secondary
                compact
                disabled={page >= result.totalPages || refreshing}
                onPress={() => setPage(value => value + 1)}
              />
            </View>
          ) : undefined
        }
      />

      <BottomActionBar>
        <ActionButton
          label="New purchase invoice"
          icon={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }}
          onPress={() => router.push("/purchases/new")}
        />
      </BottomActionBar>

      <Modal
        visible={filterOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setFilterOpen(false)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <View
            className="max-h-[85%] rounded-t-3xl border-t border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
            style={{ paddingBottom: Math.max(insets.bottom, 16) }}
          >
            <View className="flex-row items-center justify-between border-b border-line px-6 py-4 dark:border-line-dark">
              <Text className="text-heading font-bold text-ink dark:text-ink-dark">
                Filter purchases
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setFilterOpen(false)} className="px-2 py-1">
                <Text className="text-body font-semibold text-accent dark:text-accent-dark">Close</Text>
              </Pressable>
            </View>

            <ScrollView
              contentContainerClassName="gap-6 px-6 py-4"
              keyboardShouldPersistTaps="handled"
            >
              <View className="gap-3">
                <Text className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark">
                  Date range
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <ActionButton label="Today" secondary compact onPress={() => setPreset("today")} />
                  <ActionButton label="Last 7 days" secondary compact onPress={() => setPreset("week")} />
                  <ActionButton label="This month" secondary compact onPress={() => setPreset("month")} />
                  <ActionButton label="Any date" secondary compact onPress={() => setPreset("clear")} />
                </View>
                <BusinessDateField
                  label="From date"
                  value={draftStart || currentBusinessDate()}
                  onChange={value => { setDraftStart(value); setFilterError(null); }}
                  testID="filter-start-date"
                />
                {draftStart ? (
                  <Text className="text-meta text-accent dark:text-accent-dark" style={tabularNums}>
                    Selected from: {formatBusinessDate(draftStart)}
                  </Text>
                ) : (
                  <Text className="text-meta text-muted dark:text-muted-dark">
                    No start date applied (tap a preset or pick a date).
                  </Text>
                )}
                <BusinessDateField
                  label="To date"
                  value={draftEnd || currentBusinessDate()}
                  onChange={value => { setDraftEnd(value); setFilterError(null); }}
                  testID="filter-end-date"
                />
                {draftEnd ? (
                  <Text className="text-meta text-accent dark:text-accent-dark" style={tabularNums}>
                    Selected to: {formatBusinessDate(draftEnd)}
                  </Text>
                ) : (
                  <Text className="text-meta text-muted dark:text-muted-dark">
                    No end date applied.
                  </Text>
                )}
              </View>

              <View className="gap-2">
                <Text className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark">
                  Supplier
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setFilterOpen(false);
                    setPickerTarget("supplier");
                  }}
                  className="min-h-14 flex-row items-center justify-between gap-4 rounded-xl border border-line bg-canvas px-4 py-2 dark:border-line-dark dark:bg-canvas-dark"
                  style={{ borderCurve: "continuous" }}
                >
                  <Text
                    className={`flex-1 text-body ${
                      draftSupplier ? "font-semibold text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                    }`}
                  >
                    {draftSupplier?.name ?? "All suppliers"}
                  </Text>
                  <Text className="text-meta font-semibold text-accent dark:text-accent-dark">
                    {draftSupplier ? "Change" : "Choose"}
                  </Text>
                </Pressable>
                {draftSupplier ? (
                  <Pressable accessibilityRole="button" onPress={() => setDraftSupplier(null)}>
                    <Text className="text-meta font-semibold text-muted dark:text-muted-dark">
                      Clear supplier filter
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <View className="gap-2">
                <Text className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark">
                  Product
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setFilterOpen(false);
                    setPickerTarget("product");
                  }}
                  className="min-h-14 flex-row items-center justify-between gap-4 rounded-xl border border-line bg-canvas px-4 py-2 dark:border-line-dark dark:bg-canvas-dark"
                  style={{ borderCurve: "continuous" }}
                >
                  <Text
                    className={`flex-1 text-body ${
                      draftProduct ? "font-semibold text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                    }`}
                  >
                    {draftProduct?.name ?? "All products"}
                  </Text>
                  <Text className="text-meta font-semibold text-accent dark:text-accent-dark">
                    {draftProduct ? "Change" : "Choose"}
                  </Text>
                </Pressable>
                {draftProduct ? (
                  <Pressable accessibilityRole="button" onPress={() => setDraftProduct(null)}>
                    <Text className="text-meta font-semibold text-muted dark:text-muted-dark">
                      Clear product filter
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {filterError ? (
                <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
                  {filterError}
                </Text>
              ) : null}

              <View className="flex-row gap-4 pt-2">
                <ActionButton
                  label="Reset"
                  secondary
                  onPress={() => {
                    setDraftStart("");
                    setDraftEnd("");
                    setDraftSupplier(null);
                    setDraftProduct(null);
                    setFilterError(null);
                  }}
                  style={{ flex: 1 }}
                />
                <ActionButton
                  label="Apply filters"
                  onPress={applyFilters}
                  testID="apply-purchase-filters"
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
