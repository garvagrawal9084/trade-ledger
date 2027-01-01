import { Link, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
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
import {
  cancelDamageHandover,
  getDamageHandover,
  type DamageHandoverDetail,
} from "@/features/sales/damage-handover-api";
import { errorMessage, invalidateScreenReads } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";
import { formatDamageUnitLabel } from "@/utils/quantity";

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

export default function DamageHandoverDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const [handover, setHandover] = useState<DamageHandoverDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);

  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadHandover = useCallback((signal?: AbortSignal) => {
    getDamageHandover(id, signal)
      .then(value => {
        if (!signal?.aborted) {
          setHandover(value);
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
    loadHandover(controller.signal);
    return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Manual refresh restarts the focused request.
  }, [loadHandover, reload]));

  function refresh() {
    invalidateScreenReads();
    setRefreshing(true);
    setReload(value => value + 1);
  }

  async function confirmCancel() {
    if (!handover || cancelling) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      setCancelError("Enter a reason for cancelling this handover.");
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await cancelDamageHandover(handover.id, trimmed, handover.version);
      setHandover(updated);
      useLedgerStore.getState().markReportsDirty();
      setShowCancelForm(false);
      setCancelReason("");
    } catch (failure) {
      setCancelError(errorMessage(failure));
    } finally {
      setCancelling(false);
    }
  }

  if (!handover) {
    return (
      <StatePanel
        kind={error ? "error" : "loading"}
        title={error ? "Unable to load handover" : "Loading handover…"}
        message={error ?? undefined}
        actionLabel={error ? "Try again" : undefined}
        onAction={refresh}
      />
    );
  }

  const cancelled = handover.status === "cancelled";
  const cancellationEntry = handover.auditLogs.find(entry => entry.action === "cancelled");

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <AmbientBackdrop />
      <Stack.Screen options={{ title: handover.handoverNumber }} />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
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
          eyebrow="Supplier damage handover"
          title={handover.handoverNumber}
          subtitle={handover.reference ? `${handover.supplierName} · ${handover.reference}` : handover.supplierName}
          statusLabel={cancelled ? "Cancelled" : "Recorded"}
          metricLabel={cancelled ? "Original credit (cancelled)" : "Credit granted"}
          metricValue={formatMoney(handover.totalCreditMinor)}
          strikethroughMetric={cancelled}
          tone={cancelled ? "rose" : "amber"}
          meta={[
            { label: "Date", value: formatBusinessDate(handover.businessDate), tabular: true },
            { label: "Lines", value: String(handover.itemCount), tabular: true },
            { label: "Balance after", value: formatMoney(handover.creditBalanceAfterMinor), tabular: true },
          ]}
        />

        {cancelled && cancellationEntry ? (
          <View
            className="gap-2 rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text className="text-meta font-semibold uppercase tracking-widest text-danger dark:text-danger-dark">
              Handover cancelled
            </Text>
            <Text className="text-body font-semibold text-danger dark:text-danger-dark">
              {cancellationEntry.reason}
            </Text>
            <Text className="text-meta text-danger dark:text-danger-dark" style={tabularNums}>
              {formatTimestamp(cancellationEntry.createdAt)} · Returned quantities are available to hand over again
            </Text>
          </View>
        ) : null}

        <FormSection title="Handed-over damaged stock">
          {handover.items.map((item, index) => {
            const unitText = item.piecesPerCrate != null
              ? formatDamageUnitLabel(item.unit, item.piecesPerCrate)
              : (item.unit ?? "units");
            return (
              <Link
                key={`${item.driverSaleId}:${item.productId}`}
                href={{ pathname: "/sales/dispatches/[id]", params: { id: item.driverSaleId } }}
                asChild
              >
                <Pressable
                  accessibilityRole="link"
                  className={`flex-row items-center justify-between gap-4 active:opacity-75 ${
                    index < handover.items.length - 1 ? "border-b border-line pb-4 dark:border-line-dark" : ""
                  }`}
                >
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                      {item.productName}
                    </Text>
                    <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                      {item.quantity} {unitText} · {item.dispatchNumber} ({item.driverName})
                    </Text>
                    <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                      Dispatch date {formatBusinessDate(item.dispatchBusinessDate)}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                      {formatMoney(item.creditMinor)}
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
          })}
        </FormSection>

        <SummaryCard
          title="Supplier credit impact"
          totalLabel="Total credit granted"
          totalValue={formatMoney(handover.totalCreditMinor)}
        >
          <SummaryRow label="Supplier" value={handover.supplierName} />
          <SummaryRow label="Credit balance after handover" value={formatMoney(handover.creditBalanceAfterMinor)} tone="muted" />
        </SummaryCard>

        {handover.notes ? (
          <FormSection title="Notes">
            <Text className="text-body text-ink dark:text-ink-dark">{handover.notes}</Text>
          </FormSection>
        ) : null}

        {handover.auditLogs.length > 0 ? (
          <FormSection title="Cancellation history">
            {handover.auditLogs.map(entry => (
              <View key={entry.id} className="gap-1">
                <View className="flex-row items-center justify-between gap-2">
                  <StatusBadge label="Cancelled" tone="danger" />
                  <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                    {formatTimestamp(entry.createdAt)}
                  </Text>
                </View>
                <Text className="text-body text-ink dark:text-ink-dark">{entry.reason}</Text>
              </View>
            ))}
          </FormSection>
        ) : null}

        <Text className="text-center text-meta text-muted dark:text-muted-dark" style={tabularNums}>
          Recorded {formatTimestamp(handover.createdAt)}
        </Text>

        {!cancelled ? (
          showCancelForm ? (
            <FormSection title="Cancel this handover">
              <Text className="text-body text-muted dark:text-muted-dark">
                Cancelling deducts the granted credit from the supplier&apos;s balance (if unused) and returns the damaged quantities to pending handover.
              </Text>
              <FormField
                label="Cancellation reason"
                value={cancelReason}
                onChangeText={value => { setCancelReason(value); setCancelError(null); }}
                placeholder="e.g. Wrong supplier selected"
                maxLength={500}
                multiline
                error={cancelError ?? undefined}
              />
              <View className="flex-row gap-4">
                <ActionButton
                  label="Keep handover"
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
              label="Cancel handover"
              destructive
              icon={{ ios: "xmark.circle", android: "cancel", web: "cancel" }}
              onPress={() => setShowCancelForm(true)}
              testID="cancel-damage-handover"
            />
          )
        ) : null}
      </ScrollView>
    </View>
  );
}
