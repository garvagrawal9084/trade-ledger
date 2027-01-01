import { Link, router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { DocumentHero } from "@/components/ui/document-hero";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import { StatePanel } from "@/components/ui/state-panel";
import { formatBusinessDate } from "@/features/purchases/business-date";
import { cancelPayment, getPayment, type PaymentDetail } from "@/features/payments/payment-api";
import { errorMessage, invalidateScreenReads } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";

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

export default function PaymentReceiptDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const [receipt, setReceipt] = useState<PaymentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getPayment(id, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) {
          setReceipt(value);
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
    invalidateScreenReads();
    setError(null);
    setRefreshing(true);
    setReload(value => value + 1);
  }

  async function confirmCancel() {
    if (!receipt || cancelling) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      setCancelError("Enter a reason for cancelling this payment receipt.");
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await cancelPayment(receipt.id, trimmed);
      setReceipt(updated);
      useLedgerStore.getState().markReportsDirty();
      setShowCancelForm(false);
      setCancelReason("");
    } catch (failure) {
      setCancelError(errorMessage(failure));
    } finally {
      setCancelling(false);
    }
  }

  if (!receipt) {
    return (
      <StatePanel
        kind={error ? "error" : "loading"}
        title={error ? "Unable to load receipt" : "Loading receipt…"}
        message={error ?? undefined}
        actionLabel={error ? "Try again" : undefined}
        onAction={refresh}
      />
    );
  }

  const cancelled = receipt.status === "cancelled";

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <AmbientBackdrop />
      <Stack.Screen options={{ title: receipt.receiptNumber }} />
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
          eyebrow="Payment receipt"
          title={receipt.receiptNumber}
          subtitle={receipt.reference ? `Ref · ${receipt.reference}` : undefined}
          statusLabel={cancelled ? "Cancelled" : "Recorded"}
          metricLabel={cancelled ? "Original amount (cancelled)" : "Amount paid"}
          metricValue={formatMoney(receipt.amountMinor)}
          strikethroughMetric={cancelled}
          tone={cancelled ? "rose" : "emerald"}
          meta={[
            { label: "Payment date", value: formatBusinessDate(receipt.businessDate), tabular: true },
            { label: "Supplier", value: receipt.supplierName ?? "—" },
            { label: "Invoices", value: String(receipt.allocationCount), tabular: true },
          ]}
        />

        <ActionButton
          label="Print / PDF"
          icon={{ ios: "printer", android: "print", web: "print" }}
          onPress={() => router.push({ pathname: "/purchases/payments/print/[id]", params: { id: receipt.id } })}
          disabled={refreshing || cancelling}
          testID="open-payment-print"
        />

        {cancelled && receipt.cancellation ? (
          <View
            className="gap-2 rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text className="text-meta font-semibold uppercase tracking-widest text-danger dark:text-danger-dark">
              Receipt cancelled
            </Text>
            <Text className="text-body font-semibold text-danger dark:text-danger-dark">
              {receipt.cancellation.reason}
            </Text>
            <Text className="text-meta text-danger dark:text-danger-dark" style={tabularNums}>
              {formatTimestamp(receipt.cancellation.cancelledAt)} · Excluded from paid totals
            </Text>
          </View>
        ) : null}

        <FormSection title="Allocated purchase invoices">
          {receipt.allocations.map((allocation, index) => {
            const displayNumber = allocation.supplierInvoiceNumber ?? allocation.invoiceNumber ?? allocation.purchaseId;
            return (
              <Link
                key={allocation.purchaseId}
                href={{ pathname: "/purchases/invoice/[id]", params: { id: allocation.purchaseId } }}
                asChild
              >
                <Pressable
                  accessibilityRole="link"
                  className={`flex-row items-center justify-between gap-4 active:opacity-75 ${
                    index < receipt.allocations.length - 1 ? "border-b border-line pb-4 dark:border-line-dark" : ""
                  }`}
                >
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body font-semibold text-ink dark:text-ink-dark" numberOfLines={1}>
                      {displayNumber}
                    </Text>
                    <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                      {allocation.businessDate ? formatBusinessDate(allocation.businessDate) : "Date unavailable"}
                      {allocation.supplierInvoiceNumber && allocation.invoiceNumber ? ` · ${allocation.invoiceNumber}` : ""}
                      {allocation.payableMinor !== null ? ` · Payable ${formatMoney(allocation.payableMinor)}` : ""}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                      {formatMoney(allocation.amountMinor)}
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

        {receipt.notes ? (
          <FormSection title="Notes">
            <Text className="text-body text-ink dark:text-ink-dark">{receipt.notes}</Text>
          </FormSection>
        ) : null}

        <Text className="text-center text-meta text-muted dark:text-muted-dark" style={tabularNums}>
          Recorded {formatTimestamp(receipt.createdAt)}
        </Text>

        {!cancelled ? (
          showCancelForm ? (
            <FormSection title="Cancel this receipt">
              <Text className="text-body text-muted dark:text-muted-dark">
                Cancelling keeps this receipt in history for auditing and restores the unpaid balance on the linked invoice(s).
              </Text>
              <FormField
                label="Cancellation reason"
                value={cancelReason}
                onChangeText={value => { setCancelReason(value); setCancelError(null); }}
                placeholder="e.g. Entered wrong amount or bounced transfer"
                maxLength={500}
                multiline
                error={cancelError ?? undefined}
              />
              <View className="flex-row gap-4">
                <ActionButton
                  label="Keep receipt"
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
              label="Cancel receipt"
              destructive
              icon={{ ios: "xmark.circle", android: "cancel", web: "cancel" }}
              onPress={() => setShowCancelForm(true)}
              testID="cancel-payment"
            />
          )
        ) : null}
      </ScrollView>
    </View>
  );
}
