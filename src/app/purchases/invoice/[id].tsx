import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatePanel } from "@/components/ui/state-panel";
import { formatBusinessDate } from "@/features/purchases/business-date";
import { getPurchase } from "@/features/purchases/purchase-api";
import { errorMessage } from "@/services/api";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";

const tabular = { fontVariant: ["tabular-nums"] as ("tabular-nums")[] };

function hasPositiveValue(value: string) {
  const trimmed = value.trim();
  return trimmed !== "" && !/^0+(?:\.0+)?$/.test(trimmed);
}

function statusLabel(status: string) {
  if (!status) return "";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}

function SummaryRow({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "accent" | "muted";
}) {
  const valueClass =
    tone === "accent"
      ? "font-semibold text-accent dark:text-accent-dark"
      : tone === "muted"
        ? "font-medium text-muted dark:text-muted-dark"
        : "font-semibold text-ink dark:text-ink-dark";
  return (
    <View className="flex-row items-center justify-between gap-4">
      <Text className="flex-1 text-sm text-muted dark:text-muted-dark">{label}</Text>
      <Text className={`text-sm ${valueClass}`} style={tabular}>
        {value}
      </Text>
    </View>
  );
}

export default function SavedPurchase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const [result, setResult] = useState<Awaited<ReturnType<typeof getPurchase>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getPurchase(id, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) {
          setResult(value);
          setError(null);
          setRefreshing(false);
        }
      })
      .catch(failure => {
        if (!controller.signal.aborted) {
          setError(errorMessage(failure));
          setRefreshing(false);
        }
      });
    return () => controller.abort();
  }, [id, reload]);

  function refresh() {
    setRefreshing(true);
    setReload(value => value + 1);
  }

  if (!result) {
    return (
      <StatePanel
        kind={error ? "error" : "loading"}
        title={error ? "Unable to load invoice" : "Loading invoice…"}
        message={error ?? undefined}
        actionLabel={error ? "Try again" : undefined}
        onAction={refresh}
      />
    );
  }

  const displayNumber = result.supplierInvoiceNumber ?? result.invoiceNumber;
  const itemCount = result.suppliers.reduce((sum, supplier) => sum + supplier.items.length, 0);
  const showDiscount = result.discountTotalMinor !== null && result.discountTotalMinor > 0;

  return (
    <>
      <Stack.Screen options={{ title: displayNumber }} />
      <ScrollView
        className="flex-1 bg-canvas dark:bg-canvas-dark"
        contentContainerClassName="w-full max-w-2xl self-center gap-5 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />
        }
      >
        {error ? (
          <View className="rounded-xl border border-danger bg-dangersoft px-4 py-3 dark:border-danger-dark dark:bg-dangersoft-dark">
            <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">
              {error}
            </Text>
          </View>
        ) : null}

        {/* Hero invoice header */}
        <View
          className="gap-5 rounded-3xl bg-hero p-5"
          style={{ borderCurve: "continuous" }}
        >
          <View className="flex-row items-start justify-between gap-3">
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-xs font-semibold uppercase tracking-widest text-heromuted">
                Purchase invoice
              </Text>
              <Text
                selectable
                className="text-2xl font-bold tracking-tight text-heroink"
              >
                {displayNumber}
              </Text>
              {result.supplierInvoiceNumber ? (
                <Text selectable className="text-xs text-heromuted">
                  System ref · {result.invoiceNumber}
                </Text>
              ) : null}
            </View>
            <View className="rounded-full bg-herosoft px-3 py-1.5">
              <Text className="text-xs font-semibold text-heroink">
                {statusLabel(result.status)}
              </Text>
            </View>
          </View>

          <View className="gap-1">
            <Text className="text-xs font-medium text-heromuted">Total payable</Text>
            <Text
              className="text-[34px] font-bold tracking-tight text-heroink"
              style={tabular}
            >
              {result.payableMinor === null ? "Draft" : formatMoney(result.payableMinor)}
            </Text>
          </View>

          <View className="flex-row flex-wrap items-center gap-x-5 gap-y-2 border-t border-herosoft pt-4">
            <View className="gap-0.5">
              <Text className="text-[11px] uppercase tracking-wider text-heromuted">Date</Text>
              <Text className="text-sm font-semibold text-heroink">
                {formatBusinessDate(result.businessDate)}
              </Text>
            </View>
            <View className="gap-0.5">
              <Text className="text-[11px] uppercase tracking-wider text-heromuted">Suppliers</Text>
              <Text className="text-sm font-semibold text-heroink" style={tabular}>
                {result.supplierCount}
              </Text>
            </View>
            <View className="gap-0.5">
              <Text className="text-[11px] uppercase tracking-wider text-heromuted">Items</Text>
              <Text className="text-sm font-semibold text-heroink" style={tabular}>
                {itemCount}
              </Text>
            </View>
          </View>
        </View>

        {/* Supplier line-item breakdowns */}
        <View className="gap-3">
          <Text
            accessibilityRole="header"
            className="text-xs font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
          >
            Purchases by supplier
          </Text>

          {result.suppliers.map(supplier => {
            const hasCredits =
              supplier.creditAppliedMinor > 0 ||
              supplier.creditEarnedMinor > 0 ||
              supplier.creditBalanceMinor !== null;
            return (
              <View
                key={supplier.supplierId ?? supplier.supplierName}
                className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
                style={{ borderCurve: "continuous" }}
              >
                {/* Supplier header */}
                <View className="flex-row items-center justify-between gap-3 border-b border-line bg-canvas px-4 py-3.5 dark:border-line-dark dark:bg-canvas-dark">
                  <View className="min-w-0 flex-1 gap-0.5">
                    <Text className="text-base font-bold text-ink dark:text-ink-dark">
                      {supplier.supplierName}
                    </Text>
                    <Text className="text-xs text-muted dark:text-muted-dark">
                      {supplier.items.length} {supplier.items.length === 1 ? "item" : "items"}
                      {supplier.supplierInvoiceNumber &&
                      supplier.supplierInvoiceNumber !== result.supplierInvoiceNumber
                        ? ` · Ref ${supplier.supplierInvoiceNumber}`
                        : ""}
                    </Text>
                  </View>
                  {supplier.payableMinor !== null ? (
                    <Text
                      className="text-base font-bold text-ink dark:text-ink-dark"
                      style={tabular}
                    >
                      {formatMoney(supplier.payableMinor)}
                    </Text>
                  ) : null}
                </View>

                {/* Line items */}
                <View className="px-4">
                  {supplier.items.map((item, index) => {
                    const damaged = hasPositiveValue(item.damagedQuantity);
                    const discounted =
                      item.discountAmountMinor !== null && item.discountAmountMinor > 0;
                    const credited = item.damageCreditMinor > 0;
                    const showChips = damaged || discounted || credited;

                    return (
                      <View
                        key={item.productId}
                        className={`flex-row items-start justify-between gap-3 py-3.5 ${
                          index < supplier.items.length - 1
                            ? "border-b border-line dark:border-line-dark"
                            : ""
                        }`}
                      >
                        <View className="min-w-0 flex-1 gap-1">
                          <Text className="text-[15px] font-semibold text-ink dark:text-ink-dark">
                            {item.productName}
                          </Text>
                          <Text className="text-xs text-muted dark:text-muted-dark" style={tabular}>
                            {item.quantity} {item.unit ?? "units"} × {formatMoney(item.unitPriceMinor)}
                          </Text>
                          {showChips ? (
                            <View className="flex-row flex-wrap gap-1.5 pt-1">
                              {damaged ? (
                                <View className="rounded-md bg-dangersoft px-2 py-0.5 dark:bg-dangersoft-dark">
                                  <Text className="text-[11px] font-semibold text-danger dark:text-danger-dark">
                                    Damage {item.damagedQuantity}
                                  </Text>
                                </View>
                              ) : null}
                              {discounted ? (
                                <View className="rounded-md bg-accentsoft px-2 py-0.5 dark:bg-accentsoft-dark">
                                  <Text
                                    className="text-[11px] font-semibold text-accent dark:text-accent-dark"
                                    style={tabular}
                                  >
                                    LESS −{formatMoney(item.discountAmountMinor!)}
                                  </Text>
                                </View>
                              ) : null}
                              {credited ? (
                                <View className="rounded-md bg-accentsoft px-2 py-0.5 dark:bg-accentsoft-dark">
                                  <Text
                                    className="text-[11px] font-semibold text-accent dark:text-accent-dark"
                                    style={tabular}
                                  >
                                    Credit +{formatMoney(item.damageCreditMinor)}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                          ) : null}
                        </View>

                        <View className="items-end gap-0.5">
                          <Text
                            className="text-[15px] font-semibold text-ink dark:text-ink-dark"
                            style={tabular}
                          >
                            {item.totalAmountMinor !== null
                              ? formatMoney(item.totalAmountMinor)
                              : "—"}
                          </Text>
                          {discounted ? (
                            <Text
                              className="text-[11px] text-muted dark:text-muted-dark"
                              style={tabular}
                            >
                              net of LESS
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </View>

                {/* Supplier subtotal footer */}
                <View className="gap-2 border-t border-line bg-canvas px-4 py-3 dark:border-line-dark dark:bg-canvas-dark">
                  {hasCredits && supplier.netTotalMinor !== null ? (
                    <SummaryRow label="Subtotal" value={formatMoney(supplier.netTotalMinor)} />
                  ) : null}
                  {supplier.creditAppliedMinor > 0 ? (
                    <SummaryRow
                      label="Prior credit applied"
                      value={`−${formatMoney(supplier.creditAppliedMinor)}`}
                      tone="accent"
                    />
                  ) : null}
                  {supplier.creditEarnedMinor > 0 ? (
                    <SummaryRow
                      label="Damage credit earned"
                      value={`+${formatMoney(supplier.creditEarnedMinor)}`}
                      tone="accent"
                    />
                  ) : null}
                  {supplier.creditBalanceMinor !== null ? (
                    <SummaryRow
                      label="Remaining credit balance"
                      value={formatMoney(supplier.creditBalanceMinor)}
                      tone="muted"
                    />
                  ) : null}
                  <View
                    className={`flex-row items-center justify-between gap-4 ${
                      hasCredits ? "border-t border-line pt-2 dark:border-line-dark" : ""
                    }`}
                  >
                    <Text className="text-sm font-bold text-ink dark:text-ink-dark">
                      Supplier payable
                    </Text>
                    <Text
                      className="text-base font-bold text-ink dark:text-ink-dark"
                      style={tabular}
                    >
                      {supplier.payableMinor !== null
                        ? formatMoney(supplier.payableMinor)
                        : "—"}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
        </View>

        {/* Grand payment summary */}
        <View
          className="gap-3 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
          style={{ borderCurve: "continuous" }}
        >
          <Text
            accessibilityRole="header"
            className="text-xs font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
          >
            Payment summary
          </Text>
          <View className="gap-2">
            {result.grossTotalMinor !== null ? (
              <SummaryRow label="Gross purchase" value={formatMoney(result.grossTotalMinor)} />
            ) : null}
            {showDiscount ? (
              <SummaryRow
                label="Company LESS"
                value={`−${formatMoney(result.discountTotalMinor!)}`}
                tone="accent"
              />
            ) : null}
            {result.netTotalMinor !== null ? (
              <SummaryRow label="Invoice total" value={formatMoney(result.netTotalMinor)} />
            ) : null}
            {result.creditAppliedMinor > 0 ? (
              <SummaryRow
                label="Prior credit applied"
                value={`−${formatMoney(result.creditAppliedMinor)}`}
                tone="accent"
              />
            ) : null}
            {result.creditEarnedMinor > 0 ? (
              <SummaryRow
                label="New damage credit earned"
                value={`+${formatMoney(result.creditEarnedMinor)}`}
                tone="accent"
              />
            ) : null}
          </View>
          <View className="flex-row items-center justify-between gap-4 border-t border-line pt-3 dark:border-line-dark">
            <Text className="text-base font-bold text-ink dark:text-ink-dark">Total payable</Text>
            <Text
              className="text-xl font-bold text-accent dark:text-accent-dark"
              style={tabular}
            >
              {result.payableMinor !== null ? formatMoney(result.payableMinor) : "Draft"}
            </Text>
          </View>
        </View>
      </ScrollView>
    </>
  );
}
