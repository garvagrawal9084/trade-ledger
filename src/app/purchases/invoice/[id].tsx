import { Link, router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { DocumentHero } from "@/components/ui/document-hero";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import { StatePanel } from "@/components/ui/state-panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { SummaryCard, SummaryRow } from "@/components/ui/summary-card";
import { formatBusinessDate } from "@/features/purchases/business-date";
import { cancelPurchase, getPurchase } from "@/features/purchases/purchase-api";
import { errorMessage, invalidateScreenReads } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney, formatSignedMoney } from "@/utils/money";
import { formatCrateBreakdown, formatDamageUnitLabel } from "@/utils/quantity";

function hasPositiveValue(value: string) {
  const trimmed = value.trim();
  return trimmed !== "" && !/^0+(?:\.0+)?$/.test(trimmed);
}

function statusLabel(status: string) {
  if (!status) return "";
  return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
}

function formatTimestamp(iso: string) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export default function SavedPurchase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const [result, setResult] = useState<Awaited<ReturnType<typeof getPurchase>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);

  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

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
    invalidateScreenReads();
    setRefreshing(true);
    setReload(value => value + 1);
  }

  async function confirmCancel() {
    if (!result || cancelling) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      setCancelError("Enter a reason for cancelling this purchase invoice.");
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await cancelPurchase(result.id, trimmed, result.version);
      setResult(updated);
      useLedgerStore.getState().markReportsDirty();
      setShowCancelForm(false);
      setCancelReason("");
    } catch (failure) {
      setCancelError(errorMessage(failure));
    } finally {
      setCancelling(false);
    }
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
  const showTd1 = result.tradeDiscount1TotalMinor > 0;
  const showTd2 = result.tradeDiscount2TotalMinor > 0;
  const showRoundOff = result.roundOffTotalMinor !== 0;
  const subTotalMinor = result.netTotalMinor !== null ? result.netTotalMinor - result.roundOffTotalMinor : null;
  const isCancelled = result.status === "cancelled";
  const isFinalized = result.status === "finalized";
  const cancellationEntry = result.auditLogs.find(entry => entry.action === "cancelled");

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
          metricLabel={isCancelled ? "Original payable (cancelled)" : "Total payable"}
          metricValue={result.payableMinor === null ? "Draft" : formatMoney(result.payableMinor)}
          strikethroughMetric={isCancelled}
          tone={isCancelled ? "rose" : "cobalt"}
          meta={[
            { label: "Date", value: formatBusinessDate(result.businessDate), tabular: true },
            { label: "Suppliers", value: String(result.supplierCount), tabular: true },
            { label: "Items", value: String(itemCount), tabular: true },
            { label: "Revision", value: `v${result.version + 1}`, tabular: true },
          ]}
        />

        <View className="flex-row gap-4">
          {isFinalized ? (
            <ActionButton
              label="Edit invoice"
              subtle
              icon={{ ios: "pencil", android: "edit", web: "edit" }}
              onPress={() => router.push({ pathname: "/purchases/edit/[id]", params: { id: result.id } })}
              testID="edit-purchase-invoice"
              style={{ flex: 1 }}
            />
          ) : null}
          <ActionButton
            label="Print / Save PDF"
            subtle
            icon={{ ios: "printer", android: "print", web: "print" }}
            onPress={() => router.push({ pathname: "/purchases/print/[id]", params: { id: result.id } })}
            testID="open-invoice-print"
            style={isFinalized ? undefined : { flex: 1 }}
          />
        </View>

        {isCancelled && cancellationEntry ? (
          <View
            className="gap-2 rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text className="text-meta font-semibold uppercase tracking-widest text-danger dark:text-danger-dark">
              Invoice cancelled
            </Text>
            <Text className="text-body font-semibold text-danger dark:text-danger-dark">
              {cancellationEntry.reason}
            </Text>
            <Text className="text-meta text-danger dark:text-danger-dark" style={tabularNums}>
              {formatTimestamp(cancellationEntry.createdAt)} · Excluded from purchase totals &amp; payables
            </Text>
          </View>
        ) : null}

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
            const hasAdjustments =
              supplier.tradeDiscount1Minor > 0 ||
              supplier.tradeDiscount2Minor > 0 ||
              supplier.roundOffMinor !== 0;
            const supplierLineNet =
              supplier.netTotalMinor !== null
                ? supplier.netTotalMinor + supplier.tradeDiscount1Minor + supplier.tradeDiscount2Minor - supplier.roundOffMinor
                : null;
            const supplierSubTotal =
              supplier.netTotalMinor !== null ? supplier.netTotalMinor - supplier.roundOffMinor : null;
            const showSupplierBreakdown = hasCredits || hasAdjustments;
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
                  {showSupplierBreakdown && supplierLineNet !== null ? (
                    <SummaryRow label="Subtotal" value={formatMoney(supplierLineNet)} />
                  ) : null}
                  {supplier.tradeDiscount1Minor > 0 ? (
                    <SummaryRow
                      label="Trade Discount (1)"
                      value={`−${formatMoney(supplier.tradeDiscount1Minor)}`}
                      tone="accent"
                    />
                  ) : null}
                  {supplier.tradeDiscount2Minor > 0 ? (
                    <SummaryRow
                      label="Trade Discount (2)"
                      value={`−${formatMoney(supplier.tradeDiscount2Minor)}`}
                      tone="accent"
                    />
                  ) : null}
                  {supplier.roundOffMinor !== 0 && supplierSubTotal !== null ? (
                    <>
                      <SummaryRow label="Sub total" value={formatMoney(supplierSubTotal)} />
                      <SummaryRow
                        label="Round off (R/O)"
                        value={formatSignedMoney(supplier.roundOffMinor)}
                        tone={supplier.roundOffMinor < 0 ? "accent" : "muted"}
                      />
                    </>
                  ) : null}
                  {hasCredits && hasAdjustments && supplier.netTotalMinor !== null ? (
                    <SummaryRow label="Invoice total" value={formatMoney(supplier.netTotalMinor)} />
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
                      showSupplierBreakdown ? "border-t border-line pt-2 dark:border-line-dark" : ""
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
                  {isFinalized && supplier.payableMinor !== null && supplier.outstandingMinor !== null ? (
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
          totalLabel={isCancelled ? "Original payable" : "Total payable"}
          totalValue={result.payableMinor !== null ? formatMoney(result.payableMinor) : "Draft"}
          footer={
            isFinalized && result.payableMinor !== null && result.outstandingMinor !== null ? (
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
          {showTd1 ? (
            <SummaryRow
              label="Trade Discount (1)"
              value={`−${formatMoney(result.tradeDiscount1TotalMinor)}`}
              tone="accent"
            />
          ) : null}
          {showTd2 ? (
            <SummaryRow
              label="Trade Discount (2)"
              value={`−${formatMoney(result.tradeDiscount2TotalMinor)}`}
              tone="accent"
            />
          ) : null}
          {showRoundOff && subTotalMinor !== null ? (
            <>
              <SummaryRow label="Sub total" value={formatMoney(subTotalMinor)} />
              <SummaryRow
                label="Round off (R/O)"
                value={formatSignedMoney(result.roundOffTotalMinor)}
                tone={result.roundOffTotalMinor < 0 ? "accent" : "muted"}
              />
            </>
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

        {result.auditLogs.length > 0 ? (
          <FormSection title="Edit & cancellation history">
            {result.auditLogs.map((entry, index) => (
              <View
                key={entry.id}
                className={`gap-1 ${
                  index < result.auditLogs.length - 1 ? "border-b border-line pb-4 dark:border-line-dark" : ""
                }`}
              >
                <View className="flex-row items-center justify-between gap-2">
                  <StatusBadge
                    label={entry.action === "cancelled" ? "Cancelled" : "Edited"}
                    tone={entry.action === "cancelled" ? "danger" : "cobalt"}
                  />
                  <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                    {formatTimestamp(entry.createdAt)}
                  </Text>
                </View>
                <Text className="text-body text-ink dark:text-ink-dark">{entry.reason}</Text>
                <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                  Replaced revision v{entry.previousVersion + 1}
                </Text>
              </View>
            ))}
          </FormSection>
        ) : null}

        {!isCancelled ? (
          showCancelForm ? (
            <FormSection title="Cancel this purchase invoice">
              <Text className="text-body text-muted dark:text-muted-dark">
                Cancelling keeps this invoice in history for auditing, reverses its credit balance changes (if unused), and excludes it from totals.
                {result.payments.length > 0 ? " Cancel linked payment receipt(s) first." : ""}
              </Text>
              <FormField
                label="Cancellation reason"
                value={cancelReason}
                onChangeText={value => { setCancelReason(value); setCancelError(null); }}
                placeholder="e.g. Entered duplicate invoice or wrong supplier"
                maxLength={500}
                multiline
                error={cancelError ?? undefined}
                testID="purchase-cancel-reason"
              />
              <View className="flex-row gap-4">
                <ActionButton
                  label="Keep invoice"
                  secondary
                  compact
                  disabled={cancelling}
                  onPress={() => { setShowCancelForm(false); setCancelError(null); }}
                  style={{ flex: 1 }}
                />
                <ActionButton
                  label={cancelling ? "Cancelling…" : "Confirm cancel"}
                  destructive
                  compact
                  busy={cancelling}
                  disabled={cancelling}
                  onPress={() => void confirmCancel()}
                  style={{ flex: 1 }}
                  testID="confirm-cancel-purchase"
                />
              </View>
            </FormSection>
          ) : (
            <ActionButton
              label="Cancel invoice"
              destructive
              icon={{ ios: "xmark.circle", android: "cancel", web: "cancel" }}
              onPress={() => setShowCancelForm(true)}
              testID="cancel-purchase-invoice"
            />
          )
        ) : null}
      </ScrollView>
    </View>
  );
}
