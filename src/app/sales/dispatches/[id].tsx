import { Link, router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useRef, useState } from "react";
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
import {
  addQuantity,
  calculateSettledLineAmounts,
  sumMinorAmounts,
} from "@/features/sales/draft";
import {
  cancelDriverSale,
  getDriverSale,
  settleDriverSale,
  type DriverSaleDetail,
} from "@/features/sales/driver-sale-api";
import { errorMessage, invalidateScreenReads } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";
import { formatCrateBreakdown, formatDamageUnitLabel, parseQuantity, quantityAtMost } from "@/utils/quantity";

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

function isPositiveQuantity(value: string | null | undefined) {
  return typeof value === "string" && value.trim() !== "" && !/^0+(?:\.0+)?$/.test(value.trim());
}

export default function DriverDispatchDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const [sale, setSale] = useState<DriverSaleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);

  const [returnedInputs, setReturnedInputs] = useState<Record<string, string>>({});
  const [damagedInputs, setDamagedInputs] = useState<Record<string, string>>({});
  const [showSettleErrors, setShowSettleErrors] = useState(false);
  const [settleError, setSettleError] = useState<string | null>(null);
  const [settling, setSettling] = useState(false);
  const lastVersion = useRef<number | null>(null);

  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadSale = useCallback((signal?: AbortSignal) => {
    getDriverSale(id, signal)
      .then(value => {
        if (!signal?.aborted) {
          setSale(value);
          setError(null);
          setRefreshing(false);
          if (lastVersion.current !== value.version) {
            lastVersion.current = value.version;
            const nextReturned: Record<string, string> = {};
            const nextDamaged: Record<string, string> = {};
            for (const item of value.items) {
              nextReturned[item.productId] = item.returnedQuantity ?? "";
              nextDamaged[item.productId] = item.damagedQuantity ?? "0";
            }
            setReturnedInputs(nextReturned);
            setDamagedInputs(nextDamaged);
            setShowSettleErrors(false);
            setSettleError(null);
          }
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
    loadSale(controller.signal);
    return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Manual refresh restarts the focused request.
  }, [loadSale, reload]));

  function refresh() {
    invalidateScreenReads();
    setRefreshing(true);
    setReload(value => value + 1);
  }

  function fillAllSold() {
    if (!sale) return;
    setReturnedInputs(previous => {
      const next = { ...previous };
      for (const item of sale.items) {
        if ((next[item.productId] ?? "").trim() === "") next[item.productId] = "0";
      }
      return next;
    });
    setDamagedInputs(previous => {
      const next = { ...previous };
      for (const item of sale.items) {
        if ((next[item.productId] ?? "").trim() === "") next[item.productId] = "0";
      }
      return next;
    });
    setSettleError(null);
  }

  async function finalizeInvoice() {
    if (!sale || settling) return;
    setShowSettleErrors(true);
    setSettleError(null);

    const payloadItems: { productId: string; returnedQuantity: string; damagedQuantity: string }[] = [];
    for (const item of sale.items) {
      const returned = parseQuantity(returnedInputs[item.productId] ?? "");
      const damaged = parseQuantity(damagedInputs[item.productId] ?? "");
      if (
        returned === null ||
        damaged === null ||
        !quantityAtMost(addQuantity(returned, damaged), item.dispatchedQuantity)
      ) {
        return;
      }
      payloadItems.push({ productId: item.productId, returnedQuantity: returned, damagedQuantity: damaged });
    }

    setSettling(true);
    try {
      const updated = await settleDriverSale(sale.id, sale.version, payloadItems);
      lastVersion.current = updated.version;
      setSale(updated);
      useLedgerStore.getState().markReportsDirty();
      setShowSettleErrors(false);
    } catch (failure) {
      setSettleError(errorMessage(failure));
    } finally {
      setSettling(false);
    }
  }

  async function confirmCancel() {
    if (!sale || cancelling) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      setCancelError("Enter a reason for cancelling this invoice.");
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await cancelDriverSale(sale.id, trimmed, sale.version);
      lastVersion.current = updated.version;
      setSale(updated);
      useLedgerStore.getState().markReportsDirty();
      setShowCancelForm(false);
      setCancelReason("");
    } catch (failure) {
      setCancelError(errorMessage(failure));
    } finally {
      setCancelling(false);
    }
  }

  if (!sale) {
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

  const isDispatched = sale.status === "dispatched";
  const isFinalized = sale.status === "finalized";
  const isCancelled = sale.status === "cancelled";

  // Live preview while entering good & damaged returned quantities on an open dispatch.
  const linePreviews = new Map<string, ReturnType<typeof calculateSettledLineAmounts>>();
  let previewAllValid = isDispatched && sale.items.length > 0;
  if (isDispatched) {
    for (const item of sale.items) {
      const returned = parseQuantity(returnedInputs[item.productId] ?? "");
      const damaged = parseQuantity(damagedInputs[item.productId] ?? "");
      if (
        returned === null ||
        damaged === null ||
        !quantityAtMost(addQuantity(returned, damaged), item.dispatchedQuantity)
      ) {
        previewAllValid = false;
        continue;
      }
      try {
        linePreviews.set(
          item.productId,
          calculateSettledLineAmounts(item.dispatchedQuantity, returned, item.saleUnitPriceMinor, damaged),
        );
      } catch {
        previewAllValid = false;
      }
    }
  }
  const previewGross = previewAllValid
    ? sumMinorAmounts(sale.items.map(item => linePreviews.get(item.productId)!.grossAmountMinor))
    : null;
  const previewReturn = previewAllValid
    ? sumMinorAmounts(sale.items.map(item => linePreviews.get(item.productId)!.returnAmountMinor))
    : null;
  const previewDamage = previewAllValid
    ? sumMinorAmounts(sale.items.map(item => linePreviews.get(item.productId)!.damageReturnAmountMinor))
    : null;
  const previewNet = previewAllValid
    ? sumMinorAmounts(sale.items.map(item => linePreviews.get(item.productId)!.netSalesAmountMinor))
    : null;

  const hasPendingDamageHandover =
    isFinalized && sale.items.some(item => isPositiveQuantity(item.remainingDamageQuantity));
  const hasActiveHandovers = sale.handovers.some(entry => entry.status === "recorded");
  const cancellationEntry = sale.auditLogs.find(entry => entry.action === "cancelled");

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <AmbientBackdrop />
      <Stack.Screen options={{ title: sale.dispatchNumber }} />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pt-4 sm:px-6"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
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
          eyebrow={isFinalized ? "Driver final invoice" : "Driver dispatch"}
          title={sale.dispatchNumber}
          subtitle={sale.areaName ? `${sale.driverName} · ${sale.areaName}` : sale.driverName}
          statusLabel={isCancelled ? "Cancelled" : isFinalized ? "Finalized" : "Pending returns"}
          metricLabel={
            isCancelled
              ? "Original value (cancelled)"
              : isFinalized
                ? "Final net sales"
                : "Gross dispatch value"
          }
          metricValue={formatMoney(
            (isFinalized ? sale.netSalesTotalMinor : sale.grossTotalMinor) ?? 0,
          )}
          strikethroughMetric={isCancelled}
          tone={isCancelled ? "rose" : isFinalized ? "emerald" : "sky"}
          meta={[
            { label: "Date", value: formatBusinessDate(sale.businessDate), tabular: true },
            { label: "Items", value: String(sale.items.length), tabular: true },
            { label: "Revision", value: `v${sale.version + 1}`, tabular: true },
          ]}
        />

        <ActionButton
          label="Print / PDF"
          icon={{ ios: "printer", android: "print", web: "print" }}
          onPress={() => router.push({ pathname: "/sales/dispatches/print/[id]", params: { id: sale.id } })}
          disabled={refreshing || settling || cancelling}
          testID="open-driver-print"
        />

        {!isCancelled ? (
          <View className="flex-row gap-4">
            <ActionButton
              label="Edit invoice"
              subtle
              icon={{ ios: "pencil", android: "edit", web: "edit" }}
              onPress={() => router.push({ pathname: "/sales/dispatches/edit/[id]", params: { id: sale.id } })}
              testID="edit-driver-invoice"
              style={{ flex: 1 }}
            />
            {hasPendingDamageHandover ? (
              <ActionButton
                label="Hand over damaged"
                warm
                icon={{ ios: "arrow.uturn.left.circle", android: "assignment_return", web: "assignment_return" }}
                onPress={() => router.push({ pathname: "/sales/damage-handovers/new", params: { driverSaleId: sale.id } })}
                testID="handover-damaged-from-dispatch"
              />
            ) : null}
          </View>
        ) : null}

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
              {formatTimestamp(cancellationEntry.createdAt)} · Excluded from sales totals
            </Text>
          </View>
        ) : null}

        {isDispatched ? (
          <View className="gap-4">
            <View className="flex-row items-center justify-between gap-4 px-1">
              <Text
                accessibilityRole="header"
                className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
              >
                Record returns &amp; finalize
              </Text>
              <ActionButton
                label="All sold (0)"
                compact
                secondary
                onPress={fillAllSold}
                testID="fill-zero-returns"
              />
            </View>
            <Text className="px-1 text-meta text-muted dark:text-muted-dark">
              Enter unsold good returns and damaged returns collected from retailers. Type 0 explicitly if everything was sold.
            </Text>

            {sale.items.map(item => {
              const rawRet = returnedInputs[item.productId] ?? "";
              const rawDmg = damagedInputs[item.productId] ?? "";
              const parsedRet = parseQuantity(rawRet);
              const parsedDmg = parseQuantity(rawDmg);
              const unitText = item.piecesPerCrate != null
                ? formatDamageUnitLabel(item.unit, item.piecesPerCrate)
                : (item.unit ?? "units");
              let retError: string | undefined;
              let dmgError: string | undefined;
              if (showSettleErrors) {
                if (parsedRet === null) retError = "Enter good returned qty (0 if all sold).";
                if (parsedDmg === null) dmgError = "Enter damaged qty (0 if none).";
              }
              if (parsedRet !== null && parsedDmg !== null && !quantityAtMost(addQuantity(parsedRet, parsedDmg), item.dispatchedQuantity)) {
                dmgError = `Good + damaged cannot exceed ${item.dispatchedQuantity} ${unitText}.`;
              } else if (parsedRet !== null && !quantityAtMost(parsedRet, item.dispatchedQuantity)) {
                retError = "Returns cannot exceed the dispatched quantity.";
              }
              const preview = linePreviews.get(item.productId);

              return (
                <View
                  key={item.productId}
                  className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
                  style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
                >
                  <View className="flex-row items-start justify-between gap-4">
                    <View className="min-w-0 flex-1 gap-1">
                      <Text className="text-body font-bold text-ink dark:text-ink-dark">
                        {item.productName}
                      </Text>
                      <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                        Dispatched {formatCrateBreakdown({ ...item, quantity: item.dispatchedQuantity })} × {formatMoney(item.saleUnitPriceMinor)}
                      </Text>
                    </View>
                    <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                      {formatMoney(item.grossAmountMinor ?? 0)}
                    </Text>
                  </View>

                  <View className="flex-row gap-4">
                    <View className="flex-1">
                      <FormField
                        label={`Good ret (${unitText})`}
                        value={rawRet}
                        onChangeText={value => {
                          setReturnedInputs(previous => ({ ...previous, [item.productId]: value }));
                          setSettleError(null);
                        }}
                        placeholder="0"
                        keyboardType="decimal-pad"
                        error={retError}
                        testID={`settle-return-${item.productId}`}
                      />
                    </View>
                    <View className="flex-1">
                      <FormField
                        label={`Damaged (${unitText})`}
                        value={rawDmg}
                        onChangeText={value => {
                          setDamagedInputs(previous => ({ ...previous, [item.productId]: value }));
                          setSettleError(null);
                        }}
                        placeholder="0"
                        keyboardType="decimal-pad"
                        error={dmgError}
                        testID={`settle-damage-${item.productId}`}
                      />
                    </View>
                  </View>

                  {preview ? (
                    <View className="flex-row items-center justify-between gap-4 border-t border-line pt-4 dark:border-line-dark">
                      <Text className="min-w-0 flex-1 text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                        Sold {preview.soldQuantity} {unitText} · Good −{formatMoney(preview.returnAmountMinor)}
                        {preview.damageReturnAmountMinor > 0 ? ` · Dmg −${formatMoney(preview.damageReturnAmountMinor)}` : ""}
                      </Text>
                      <Text className="text-body font-bold text-accent dark:text-accent-dark" style={tabularNums}>
                        {formatMoney(preview.netSalesAmountMinor)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            })}

            <SummaryCard
              title="Final invoice preview"
              totalLabel="Final net sales"
              totalValue={previewNet !== null ? formatMoney(previewNet) : "Confirm returns"}
            >
              <SummaryRow
                label="Gross dispatch"
                value={formatMoney(previewGross ?? sale.grossTotalMinor ?? 0)}
              />
              <SummaryRow
                label="Good returns"
                value={previewReturn !== null ? (previewReturn > 0 ? `−${formatMoney(previewReturn)}` : formatMoney(0)) : "Pending"}
                tone={previewReturn === null ? "warning" : previewReturn > 0 ? "accent" : "default"}
              />
              <SummaryRow
                label="Damaged returns (retailer)"
                value={previewDamage !== null ? (previewDamage > 0 ? `−${formatMoney(previewDamage)}` : formatMoney(0)) : "Pending"}
                tone={previewDamage === null ? "warning" : previewDamage > 0 ? "warning" : "default"}
              />
            </SummaryCard>

            {settleError ? (
              <View
                className="rounded-2xl border border-danger bg-dangersoft px-4 py-4 dark:border-danger-dark dark:bg-dangersoft-dark"
                style={{ borderCurve: "continuous" }}
              >
                <Text accessibilityRole="alert" className="text-body text-danger dark:text-danger-dark">
                  {settleError}
                </Text>
              </View>
            ) : null}

            <ActionButton
              label={settling ? "Finalizing…" : "Finalize invoice"}
              icon={{ ios: "checkmark.seal.fill", android: "verified", web: "verified" }}
              busy={settling}
              disabled={settling}
              onPress={() => void finalizeInvoice()}
              testID="finalize-driver-invoice"
            />
          </View>
        ) : (
          <View className="gap-4">
            <Text
              accessibilityRole="header"
              className="px-1 text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
            >
              Invoice items
            </Text>

            <View
              className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
              style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
            >
              {sale.items.map((item, index) => {
                const unitText = item.piecesPerCrate != null
                  ? formatDamageUnitLabel(item.unit, item.piecesPerCrate)
                  : (item.unit ?? "units");
                const hasDamage = isPositiveQuantity(item.damagedQuantity);
                const pendingHandover = isPositiveQuantity(item.remainingDamageQuantity);
                const handedOver = isPositiveQuantity(item.handedOverQuantity);

                return (
                  <View
                    key={item.productId}
                    className={`gap-2 px-4 py-4 ${
                      index < sale.items.length - 1 ? "border-b border-line dark:border-line-dark" : ""
                    }`}
                  >
                    <View className="flex-row items-start justify-between gap-4">
                      <View className="min-w-0 flex-1 gap-1">
                        <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                          {item.productName}
                        </Text>
                        <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                          Sent {formatCrateBreakdown({ ...item, quantity: item.dispatchedQuantity })}
                        </Text>
                        <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                          Good ret {item.returnedQuantity ?? "—"} · Dmg {item.damagedQuantity ?? "0"} · Sold {item.soldQuantity ?? "—"} {unitText}
                        </Text>
                        <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                          {formatMoney(item.saleUnitPriceMinor)} / {item.piecesPerCrate != null ? "pc" : (item.unit ?? "unit")}
                        </Text>
                      </View>
                      <View className="items-end gap-1">
                        <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                          {formatMoney((isFinalized ? item.netSalesAmountMinor : item.grossAmountMinor) ?? 0)}
                        </Text>
                        {item.returnAmountMinor !== null && item.returnAmountMinor > 0 ? (
                          <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                            Good −{formatMoney(item.returnAmountMinor)}
                          </Text>
                        ) : null}
                        {item.damageReturnAmountMinor !== null && item.damageReturnAmountMinor > 0 ? (
                          <Text className="text-meta text-warning dark:text-warning-dark" style={tabularNums}>
                            Dmg −{formatMoney(item.damageReturnAmountMinor)}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    {hasDamage ? (
                      <View className="flex-row flex-wrap gap-2">
                        {handedOver ? (
                          <StatusBadge label={`Handed over ${item.handedOverQuantity} ${unitText}`} tone="accent" tabular />
                        ) : null}
                        {pendingHandover ? (
                          <StatusBadge label={`Pending handover ${item.remainingDamageQuantity} ${unitText}`} tone="warning" tabular />
                        ) : (
                          <StatusBadge label="All damaged handed over" tone="accent" />
                        )}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>

            <SummaryCard
              title="Sales summary"
              totalLabel={isFinalized ? "Final net sales" : "Gross dispatch value"}
              totalValue={formatMoney((isFinalized ? sale.netSalesTotalMinor : sale.grossTotalMinor) ?? 0)}
            >
              {sale.grossTotalMinor !== null ? (
                <SummaryRow label="Gross dispatch" value={formatMoney(sale.grossTotalMinor)} />
              ) : null}
              {sale.returnTotalMinor !== null ? (
                <SummaryRow
                  label="Good returns"
                  value={sale.returnTotalMinor > 0 ? `−${formatMoney(sale.returnTotalMinor)}` : formatMoney(0)}
                  tone={sale.returnTotalMinor > 0 ? "accent" : "default"}
                />
              ) : null}
              {sale.damageReturnTotalMinor !== null && sale.damageReturnTotalMinor > 0 ? (
                <SummaryRow
                  label="Damaged returns (retailer)"
                  value={`−${formatMoney(sale.damageReturnTotalMinor)}`}
                  tone="warning"
                />
              ) : null}
            </SummaryCard>
          </View>
        )}

        {sale.handovers.length > 0 ? (
          <FormSection title="Supplier damage handovers">
            {sale.handovers.map((handover, index) => (
              <Link
                key={handover.id}
                href={{ pathname: "/sales/damage-handovers/[id]", params: { id: handover.id } }}
                asChild
              >
                <Pressable
                  accessibilityRole="link"
                  className={`flex-row items-center justify-between gap-4 active:opacity-75 ${
                    index < sale.handovers.length - 1 ? "border-b border-line pb-4 dark:border-line-dark" : ""
                  }`}
                >
                  <View className="min-w-0 flex-1 gap-1">
                    <View className="flex-row items-center gap-2">
                      <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                        {handover.handoverNumber}
                      </Text>
                      <StatusBadge
                        label={handover.status === "cancelled" ? "Cancelled" : "Recorded"}
                        tone={handover.status === "cancelled" ? "danger" : "accent"}
                      />
                    </View>
                    <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                      {handover.supplierName} · {formatBusinessDate(handover.businessDate)}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                      {formatMoney(handover.creditMinor)}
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
          </FormSection>
        ) : null}

        {sale.auditLogs.length > 0 ? (
          <FormSection title="Edit & cancellation history">
            {sale.auditLogs.map((entry, index) => (
              <View
                key={entry.id}
                className={`gap-1 ${
                  index < sale.auditLogs.length - 1 ? "border-b border-line pb-4 dark:border-line-dark" : ""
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

        <Text className="text-center text-meta text-muted dark:text-muted-dark" style={tabularNums}>
          Created {formatTimestamp(sale.createdAt)}
        </Text>

        {!isCancelled ? (
          showCancelForm ? (
            <FormSection title="Cancel this invoice">
              <Text className="text-body text-muted dark:text-muted-dark">
                Cancelling keeps this record in history for auditing and excludes it from sales totals.
                {hasActiveHandovers ? " Cancel linked supplier damage handovers first." : ""}
              </Text>
              <FormField
                label="Cancellation reason"
                value={cancelReason}
                onChangeText={value => { setCancelReason(value); setCancelError(null); }}
                placeholder="e.g. Entered wrong driver or duplicate dispatch"
                maxLength={500}
                multiline
                error={cancelError ?? undefined}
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
                />
              </View>
            </FormSection>
          ) : (
            <ActionButton
              label="Cancel invoice"
              destructive
              icon={{ ios: "xmark.circle", android: "cancel", web: "cancel" }}
              onPress={() => setShowCancelForm(true)}
              testID="cancel-driver-invoice"
            />
          )
        ) : null}
      </ScrollView>
    </View>
  );
}
