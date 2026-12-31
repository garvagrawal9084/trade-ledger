import { Link, router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { DocumentHero } from "@/components/ui/document-hero";
import { StatePanel } from "@/components/ui/state-panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { SummaryCard, SummaryRow } from "@/components/ui/summary-card";
import { formatBusinessDate } from "@/features/purchases/business-date";
import { getPurchase } from "@/features/purchases/purchase-api";
import { errorMessage } from "@/services/api";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";
import { formatCrateBreakdown, formatDamageUnitLabel } from "@/utils/quantity";

function hasPositiveValue(value: string) {
  const trimmed = value.trim();
  return trimmed !== "" && !/^0+(?:\.0+)?$/.test(trimmed);
}

function statusLabel(status: string) {
  if (!status) return "";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}

export default function SavedPurchase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const [result, setResult] = useState<Awaited<ReturnType<typeof getPurchase>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);

  const loadPurchase = useCallback((signal?: AbortSignal) => {
    getPurchase(id, signal)
      .then(value => {
        if (!signal?.aborted) {
          setResult(value);
          setError(null);
          setRefreshing(false);
        }
      })
      .catch(failure => {
        if (!signal?.aborted) {
          setError(errorMessage(failure));
          setRefreshing(false);
        }
      });
  }, [id]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setError(null);
    loadPurchase(controller.signal);
    return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Manual refresh restarts the focused request.
  }, [loadPurchase, reload]));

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
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <AmbientBackdrop />
      <Stack.Screen options={{ title: displayNumber }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pt-4 sm:px-6"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />
        }
      >
        {error ? (
          <View
            className="rounded-2xl border border-danger bg-dangersoft px-4 py-4 dark:border-danger-dark dark:bg-dangersoft-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text accessibilityRole="alert" className="text-body text-danger dark:text-danger-dark">
              {error}
            </Text>
          </View>
        ) : null}

        <DocumentHero
          eyebrow="Purchase invoice"
          title={displayNumber}
          subtitle={result.supplierInvoiceNumber ? `System ref · ${result.invoiceNumber}` : undefined}
          statusLabel={statusLabel(result.status)}
          metricLabel="Total payable"
          metricValue={result.payableMinor === null ? "Draft" : formatMoney(result.payableMinor)}
          tone="cobalt"
          meta={[
            { label: "Date", value: formatBusinessDate(result.businessDate), tabular: true },
            { label: "Suppliers", value: String(result.supplierCount), tabular: true },
            { label: "Items", value: String(itemCount), tabular: true },
          ]}
        />

        <ActionButton
          label="Print / Save PDF"
          subtle
          icon={{ ios: "printer", android: "print", web: "print" }}
          onPress={() => router.push({ pathname: "/purchases/print/[id]", params: { id: result.id } })}
          testID="open-invoice-print"
        />

        {/* Supplier line-item breakdowns */}
        <View className="gap-4">
          <Text
            accessibilityRole="header"
            className="px-1 text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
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
                style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
              >
                {/* Supplier header */}
                <View className="flex-row items-center justify-between gap-4 border-b border-line bg-surface px-4 py-4 dark:border-line-dark dark:bg-surface-dark">
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body font-bold text-ink dark:text-ink-dark">
                      {supplier.supplierName}
                    </Text>
                    <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                      {supplier.items.length} {supplier.items.length === 1 ? "item" : "items"}
                      {supplier.supplierInvoiceNumber &&
                      supplier.supplierInvoiceNumber !== result.supplierInvoiceNumber
                        ? ` · Ref ${supplier.supplierInvoiceNumber}`
                        : ""}
                    </Text>
                  </View>
                  {supplier.payableMinor !== null ? (
                    <Text
                      className="text-body font-bold text-ink dark:text-ink-dark"
                      style={tabularNums}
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
                        className={`flex-row items-start justify-between gap-4 py-4 ${
                          index < supplier.items.length - 1
                            ? "border-b border-line dark:border-line-dark"
                            : ""
                        }`}
                      >
                        <View className="min-w-0 flex-1 gap-1">
                          <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                            {item.productName}
                          </Text>
                          <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                            {formatCrateBreakdown(item)} × {formatMoney(item.unitPriceMinor)}
                          </Text>
                          {showChips ? (
                            <View className="flex-row flex-wrap gap-2 pt-1">
                              {damaged ? (
                                <StatusBadge label={`Damage ${item.damagedQuantity}${item.piecesPerCrate != null ? ` ${formatDamageUnitLabel(item.unit, item.piecesPerCrate)}` : ""}`} tone="danger" tabular />
                              ) : null}
                              {discounted ? (
                                <StatusBadge label={`LESS −${formatMoney(item.discountAmountMinor!)}`} tone="cobalt" tabular />
                              ) : null}
                              {credited ? (
                                <StatusBadge label={`Credit +${formatMoney(item.damageCreditMinor)}`} tone="accent" tabular />
                              ) : null}
                            </View>
                          ) : null}
                        </View>

                        <View className="items-end gap-1">
                          <Text
                            className="text-body font-bold text-ink dark:text-ink-dark"
                            style={tabularNums}
                          >
                            {item.totalAmountMinor !== null
                              ? formatMoney(item.totalAmountMinor)
                              : "—"}
                          </Text>
                          {discounted ? (
                            <Text className="text-meta text-muted dark:text-muted-dark">
                              net of LESS
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </View>

                {/* Supplier subtotal footer */}
                <View className="gap-2 border-t border-line bg-surface px-4 py-4 dark:border-line-dark dark:bg-surface-dark">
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
                    <Text className="text-body font-bold text-ink dark:text-ink-dark">
                      Supplier payable
                    </Text>
                    <Text
                      className="text-body font-bold text-ink dark:text-ink-dark"
                      style={tabularNums}
                    >
                      {supplier.payableMinor !== null
                        ? formatMoney(supplier.payableMinor)
                        : "—"}
                    </Text>
                  </View>
                  {result.status === "finalized" && supplier.payableMinor !== null && supplier.outstandingMinor !== null ? (
                    <>
                      <SummaryRow label="Paid" value={formatMoney(supplier.paidMinor)} tone="muted" />
                      <SummaryRow
                        label="Balance due"
                        value={supplier.outstandingMinor === 0 ? "Paid in full" : formatMoney(supplier.outstandingMinor)}
                        tone={supplier.outstandingMinor === 0 ? "accent" : "warning"}
                      />
                      {supplier.supplierId && supplier.outstandingMinor > 0 ? (
                        <View className="pt-2">
                          <ActionButton
                            label={`Record payment (${formatMoney(supplier.outstandingMinor)})`}
                            secondary
                            compact
                            icon={{ ios: "banknote", android: "payments", web: "payments" }}
                            onPress={() => router.push({
                              pathname: "/purchases/payments/new",
                              params: { supplierId: supplier.supplierId!, purchaseId: result.id },
                            })}
                          />
                        </View>
                      ) : null}
                    </>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>

        <SummaryCard
          title="Payment summary"
          totalLabel="Total payable"
          totalValue={result.payableMinor !== null ? formatMoney(result.payableMinor) : "Draft"}
          footer={
            result.status === "finalized" && result.payableMinor !== null && result.outstandingMinor !== null ? (
              <>
                <SummaryRow label="Total paid" value={formatMoney(result.paidMinor)} tone="muted" />
                <SummaryRow
                  label="Balance due"
                  value={result.outstandingMinor === 0 ? "Paid in full" : formatMoney(result.outstandingMinor)}
                  tone={result.outstandingMinor === 0 ? "accent" : "warning"}
                />
              </>
            ) : undefined
          }
        >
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
        </SummaryCard>

        {result.payments.length > 0 ? (
          <View
            className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
            style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
          >
            <Text
              accessibilityRole="header"
              className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
            >
              Payment receipts
            </Text>
            {result.payments.map((payment, index) => (
              <Link
                key={payment.id}
                href={{ pathname: "/purchases/payments/[id]", params: { id: payment.id } }}
                asChild
              >
                <Pressable
                  accessibilityRole="link"
                  className={`flex-row items-center justify-between gap-4 active:opacity-75 ${
                    index < result.payments.length - 1 ? "border-b border-line pb-4 dark:border-line-dark" : ""
                  }`}
                >
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                      {payment.receiptNumber}
                    </Text>
                    <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                      {formatBusinessDate(payment.businessDate)}
                      {payment.supplierName ? ` · ${payment.supplierName}` : ""}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <Text className="text-body font-bold text-accent dark:text-accent-dark" style={tabularNums}>
                      {formatMoney(payment.allocatedMinor)}
                    </Text>
                    <SymbolView
                      name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                      size={14}
                      tintColor={colors.muted}
                    />
                  </View>
                </Pressable>
              </Link>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
