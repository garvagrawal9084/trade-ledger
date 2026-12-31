import { router, Stack, useLocalSearchParams, usePreventRemove } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { DocumentHero } from "@/components/ui/document-hero";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import { StatePanel } from "@/components/ui/state-panel";
import type { MasterRecord } from "@/features/master-data/api";
import { BusinessDateField } from "@/features/purchases/business-date-field";
import { currentBusinessDate, formatBusinessDate, isBusinessDate } from "@/features/purchases/business-date";
import { CatalogPicker } from "@/features/purchases/catalog-picker";
import { suppliersApi } from "@/features/suppliers/api";
import { errorMessage } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney, moneyInput, parseMoneyMinor } from "@/utils/money";
import { createPaymentRequestId, validatePaymentAllocations } from "./allocation";
import { createPayment, getOutstandingInvoices, type OutstandingInvoice, type OutstandingResponse, type PaymentDetail } from "./payment-api";

type Stage = "form" | "supplier" | "saved";

function confirmDiscard(title: string, message: string, onConfirm: () => void) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`${title}\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: "Keep editing", style: "cancel" },
    { text: "Discard", style: "destructive", onPress: onConfirm },
  ]);
}

export function PaymentFormScreen() {
  const params = useLocalSearchParams<{ supplierId?: string; purchaseId?: string }>();
  const initialSupplierId = typeof params.supplierId === "string" && params.supplierId ? params.supplierId : null;
  const initialPurchaseId = typeof params.purchaseId === "string" && params.purchaseId ? params.purchaseId : null;

  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const [initialDate] = useState(currentBusinessDate);
  const [businessDate, setBusinessDate] = useState(initialDate);
  const [supplier, setSupplier] = useState<{ id: string; name: string; active?: boolean } | null>(null);
  const [stage, setStage] = useState<Stage>("form");
  const [outstandingState, setOutstandingState] = useState<{
    supplierId: string;
    version: number;
    data: OutstandingResponse | null;
    error: string | null;
  } | null>(null);
  const [outstandingReload, setOutstandingReload] = useState(0);
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<PaymentDetail | null>(null);
  const [requestId, setRequestId] = useState(createPaymentRequestId);
  const lock = useRef(false);
  const preselectedRef = useRef<string | null>(null);
  const initializedSupplierRef = useRef(false);

  const [initialSupplierError, setInitialSupplierError] = useState<string | null>(null);

  useEffect(() => {
    if (!initialSupplierId || initializedSupplierRef.current) return;
    initializedSupplierRef.current = true;
    const controller = new AbortController();
    suppliersApi.get(initialSupplierId, controller.signal)
      .then(record => {
        if (!controller.signal.aborted) {
          setSupplier({ id: record.id, name: record.name, active: record.active });
          setInitialSupplierError(null);
        }
      })
      .catch(failure => {
        if (!controller.signal.aborted) setInitialSupplierError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [initialSupplierId]);

  const supplierId = supplier?.id ?? null;

  useEffect(() => {
    if (!supplierId) return;
    const controller = new AbortController();
    getOutstandingInvoices(supplierId, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setOutstandingState({ supplierId, version: outstandingReload, data: result, error: null });
        setSupplier(current => (current && current.id === result.supplierId
          ? { id: result.supplierId, name: result.supplierName, active: result.active }
          : current));

        if (initialPurchaseId && preselectedRef.current !== `${result.supplierId}:${initialPurchaseId}`) {
          const match = result.invoices.find(invoice => invoice.purchaseId === initialPurchaseId);
          if (match) {
            preselectedRef.current = `${result.supplierId}:${initialPurchaseId}`;
            setAllocations({ [match.purchaseId]: moneyInput(match.outstandingMinor) });
          }
        }
      })
      .catch(failure => {
        if (controller.signal.aborted) return;
        setOutstandingState({ supplierId, version: outstandingReload, data: null, error: errorMessage(failure) });
      });
    return () => controller.abort();
  }, [supplierId, outstandingReload, initialPurchaseId]);

  const currentOutstanding = outstandingState?.supplierId === supplierId && outstandingState.version === outstandingReload
    ? outstandingState
    : null;
  const outstanding = currentOutstanding?.data ?? null;
  const outstandingError = currentOutstanding?.error ?? initialSupplierError;
  const loadingOutstanding = supplierId !== null && currentOutstanding === null;

  const invoices = useMemo(() => outstanding?.invoices ?? [], [outstanding]);
  const allocationCheck = useMemo(
    () => validatePaymentAllocations(invoices, allocations, parseMoneyMinor),
    [invoices, allocations],
  );
  const dateError = !isBusinessDate(businessDate) ? "Enter a valid date (YYYY-MM-DD)." : undefined;
  const referenceError = reference.trim().length > 200 ? "Reference must be at most 200 characters." : undefined;
  const notesError = notes.trim().length > 500 ? "Notes must be at most 500 characters." : undefined;
  const hasSupplierError = !supplier ? "Choose a supplier." : undefined;

  const isDirty = stage !== "saved" && (
    businessDate !== initialDate ||
    supplier !== null ||
    Object.keys(allocations).length > 0 ||
    reference.trim().length > 0 ||
    notes.trim().length > 0
  );

  const disablePrevention = usePreventRemove(isDirty || stage === "supplier", ({ repeat }) => {
    if (lock.current) return;
    if (stage === "supplier") {
      setStage("form");
      return;
    }
    confirmDiscard("Discard payment?", "This payment has not been saved yet.", () => {
      setAllocations({});
      setReference("");
      setNotes("");
      setSupplier(null);
      setBusinessDate(initialDate);
      repeat();
    });
  });

  function selectSupplier(record: MasterRecord) {
    setStage("form");
    if (supplier?.id === record.id) return;
    setSupplier({ id: record.id, name: record.name, active: record.active });
    setOutstandingState(null);
    setInitialSupplierError(null);
    setAllocations({});
    setSaveError(null);
    setShowErrors(false);
    setRequestId(createPaymentRequestId());
  }

  function toggleInvoice(invoice: OutstandingInvoice) {
    setAllocations(current => {
      const next = { ...current };
      if (Object.hasOwn(next, invoice.purchaseId)) {
        delete next[invoice.purchaseId];
      } else {
        next[invoice.purchaseId] = moneyInput(invoice.outstandingMinor);
      }
      return next;
    });
    setSaveError(null);
  }

  function updateAllocationAmount(purchaseId: string, value: string) {
    setAllocations(current => ({ ...current, [purchaseId]: value }));
    setSaveError(null);
  }

  function resetForAnother() {
    setBusinessDate(currentBusinessDate());
    setSupplier(null);
    setOutstandingState(null);
    setInitialSupplierError(null);
    setAllocations({});
    setReference("");
    setNotes("");
    setShowErrors(false);
    setSaveError(null);
    setSaved(null);
    setRequestId(createPaymentRequestId());
    setStage("form");
  }

  async function save() {
    setShowErrors(true);
    setSaveError(null);
    if (lock.current || saving) return;
    if (dateError || hasSupplierError || referenceError || notesError || !allocationCheck.valid || !supplier) return;

    lock.current = true;
    setSaving(true);
    try {
      const created = await createPayment({
        businessDate,
        supplierId: supplier.id,
        idempotencyKey: requestId,
        amountMinor: allocationCheck.totalMinor,
        allocations: allocationCheck.selected,
        ...(reference.trim() ? { reference: reference.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      setSaved(created);
      useLedgerStore.getState().markReportsDirty();
      setStage("saved");
      disablePrevention();
    } catch (failure) {
      setSaveError(errorMessage(failure));
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  if (stage === "supplier") {
    return (
      <>
        <Stack.Screen options={{ title: "Select supplier" }} />
        <CatalogPicker
          api={suppliersApi}
          singular="supplier"
          plural="suppliers"
          status="all"
          closeLabel="Back to payment"
          selectedIds={supplier ? [supplier.id] : []}
          onSelect={selectSupplier}
          onClose={() => setStage("form")}
          details={record => (record.active ? "Active supplier" : "Inactive supplier — settle past balances")}
        />
      </>
    );
  }

  if (stage === "saved" && saved) {
    return (
      <>
        <Stack.Screen options={{ title: "Receipt saved" }} />
        <ScrollView
          className="flex-1 bg-canvas dark:bg-canvas-dark"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pt-4 sm:px-6"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
        >
          <DocumentHero
            eyebrow="Payment recorded"
            title={saved.receiptNumber}
            subtitle={`Paid to ${saved.supplierName ?? "supplier"}`}
            statusLabel="Recorded"
            metricLabel="Amount paid"
            metricValue={formatMoney(saved.amountMinor)}
            celebrate
            meta={[
              { label: "Payment date", value: formatBusinessDate(saved.businessDate), tabular: true },
              { label: "Invoices", value: String(saved.allocations.length), tabular: true },
            ]}
          />

          <FormSection title="Allocated invoices">
            {saved.allocations.map((allocation, index) => (
              <View
                key={allocation.purchaseId}
                className={`flex-row items-center justify-between gap-4 ${index < saved.allocations.length - 1 ? "border-b border-line pb-4 dark:border-line-dark" : ""}`}
              >
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                    {allocation.supplierInvoiceNumber ?? allocation.invoiceNumber ?? allocation.purchaseId}
                  </Text>
                  {allocation.supplierInvoiceNumber && allocation.invoiceNumber ? (
                    <Text className="text-meta text-muted dark:text-muted-dark">{allocation.invoiceNumber}</Text>
                  ) : null}
                </View>
                <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                  {formatMoney(allocation.amountMinor)}
                </Text>
              </View>
            ))}
          </FormSection>

          <View className="gap-4">
            <ActionButton
              label="View receipt"
              onPress={() => router.replace({ pathname: "/purchases/payments/[id]", params: { id: saved.id } })}
            />
            <ActionButton label="Record another payment" subtle onPress={resetForAnother} />
            <ActionButton label="Payment history" secondary onPress={() => router.replace("/purchases/payments")} />
          </View>
        </ScrollView>
      </>
    );
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <Stack.Screen options={{ title: "Record payment" }} />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4 sm:px-6"
      >
        <FormSection title="Payment details">
          <BusinessDateField
            label="Payment date"
            testID="payment-date"
            value={businessDate}
            onChange={value => { setBusinessDate(value); setSaveError(null); }}
            error={showErrors ? dateError : undefined}
          />
          <View className="gap-2">
            <Text className="text-body font-semibold text-ink dark:text-ink-dark">Supplier</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={supplier ? `Change supplier: ${supplier.name}` : "Select supplier"}
              onPress={() => setStage("supplier")}
              testID="choose-payment-supplier"
              className="min-h-14 flex-row items-center justify-between gap-4 rounded-xl border border-line bg-canvas px-4 py-2 active:bg-surface dark:border-line-dark dark:bg-canvas-dark dark:active:bg-surface-dark"
              style={{ borderCurve: "continuous" }}
            >
              <View className="min-w-0 flex-1">
                <Text className={`text-body ${supplier ? "font-semibold text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"}`}>
                  {supplier ? supplier.name : "Choose a supplier"}
                </Text>
                {supplier && supplier.active === false ? (
                  <Text className="text-meta text-muted dark:text-muted-dark">Inactive supplier</Text>
                ) : null}
              </View>
              <SymbolView
                name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                size={16}
                tintColor={colors.muted}
              />
            </Pressable>
            {showErrors && hasSupplierError ? (
              <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
                {hasSupplierError}
              </Text>
            ) : null}
          </View>
        </FormSection>

        {supplier ? (
          <View className="gap-4">
            <View className="flex-row items-end justify-between gap-4 px-1">
              <Text
                accessibilityRole="header"
                className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
              >
                Unpaid invoices
              </Text>
              {outstanding ? (
                <Text className="text-meta font-semibold text-warning dark:text-warning-dark" style={tabularNums}>
                  Due {formatMoney(outstanding.totalOutstandingMinor)}
                </Text>
              ) : null}
            </View>

            {loadingOutstanding && !outstanding ? (
              <StatePanel kind="loading" title="Loading unpaid invoices…" />
            ) : outstandingError ? (
              <StatePanel
                kind="error"
                title="Unable to load invoices"
                message={outstandingError}
                actionLabel="Try again"
                onAction={() => setOutstandingReload(value => value + 1)}
              />
            ) : invoices.length === 0 ? (
              <StatePanel
                title="All caught up"
                message={`${supplier.name} has no unpaid finalized purchase invoices.`}
                icon={{ ios: "checkmark.seal", android: "verified", web: "verified" }}
              />
            ) : (
              <View className="gap-4">
                {invoices.map(invoice => {
                  const isSelected = Object.hasOwn(allocations, invoice.purchaseId);
                  const lineError = showErrors ? allocationCheck.errors[invoice.purchaseId] : undefined;
                  const displayNumber = invoice.supplierInvoiceNumber ?? invoice.invoiceNumber;

                  return (
                    <View
                      key={invoice.purchaseId}
                      className={`gap-4 rounded-2xl border p-4 ${
                        isSelected
                          ? "border-accent bg-accenttint dark:border-accent-dark dark:bg-accenttint-dark"
                          : "border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
                      }`}
                      style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
                    >
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: isSelected }}
                        accessibilityLabel={`${displayNumber}, due ${formatMoney(invoice.outstandingMinor)}`}
                        onPress={() => toggleInvoice(invoice)}
                        className="flex-row items-center gap-4 active:opacity-75"
                      >
                        <SymbolView
                          name={isSelected
                            ? { ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" }
                            : { ios: "circle", android: "radio_button_unchecked", web: "radio_button_unchecked" }}
                          size={24}
                          tintColor={isSelected ? colors.accent : colors.muted}
                        />
                        <View className="min-w-0 flex-1 gap-1">
                          <Text className="text-body font-semibold text-ink dark:text-ink-dark" numberOfLines={1}>
                            {displayNumber}
                          </Text>
                          <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                            {formatBusinessDate(invoice.businessDate)}
                            {invoice.supplierInvoiceNumber ? ` · ${invoice.invoiceNumber}` : ""}
                            {invoice.paidMinor > 0 ? ` · Paid ${formatMoney(invoice.paidMinor)}` : ""}
                          </Text>
                        </View>
                        <View className="items-end">
                          <Text className="text-meta text-muted dark:text-muted-dark">Due</Text>
                          <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                            {formatMoney(invoice.outstandingMinor)}
                          </Text>
                        </View>
                      </Pressable>

                      {isSelected ? (
                        <View className="gap-4 border-t border-accentborder pt-4 dark:border-accentborder-dark">
                          <FormField
                            label="Amount to pay (₹)"
                            value={allocations[invoice.purchaseId]}
                            onChangeText={value => updateAllocationAmount(invoice.purchaseId, value)}
                            keyboardType="decimal-pad"
                            placeholder="0.00"
                            error={lineError}
                            hint={`Original payable ${formatMoney(invoice.payableMinor)} · Remaining ${formatMoney(invoice.outstandingMinor)}`}
                          />
                          {allocations[invoice.purchaseId] !== moneyInput(invoice.outstandingMinor) ? (
                            <ActionButton
                              label={`Pay full due (${formatMoney(invoice.outstandingMinor)})`}
                              secondary
                              compact
                              onPress={() => updateAllocationAmount(invoice.purchaseId, moneyInput(invoice.outstandingMinor))}
                            />
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}

            {showErrors && invoices.length > 0 && allocationCheck.summaryError ? (
              <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
                {allocationCheck.summaryError}
              </Text>
            ) : null}
          </View>
        ) : null}

        <FormSection title="Receipt reference & notes">
          <FormField
            label="Payment reference (optional)"
            value={reference}
            onChangeText={value => { setReference(value); setSaveError(null); }}
            placeholder="e.g. Cash, UPI UTR, NEFT ref"
            maxLength={200}
            error={showErrors ? referenceError : undefined}
          />
          <FormField
            label="Notes (optional)"
            value={notes}
            onChangeText={value => { setNotes(value); setSaveError(null); }}
            placeholder="Optional note for this receipt"
            multiline
            maxLength={500}
            error={showErrors ? notesError : undefined}
          />
        </FormSection>

        {saveError ? (
          <View
            className="rounded-2xl border border-danger bg-dangersoft px-4 py-4 dark:border-danger-dark dark:bg-dangersoft-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text accessibilityRole="alert" className="text-body text-danger dark:text-danger-dark">
              {saveError}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <BottomActionBar>
        <View className="flex-row items-center justify-between gap-4 px-1 pb-1">
          <Text className="text-meta font-medium text-muted dark:text-muted-dark" style={tabularNums}>
            {allocationCheck.selected.length} {allocationCheck.selected.length === 1 ? "invoice" : "invoices"} selected
          </Text>
          <Text className="text-heading font-bold tracking-tight text-accent dark:text-accent-dark" style={tabularNums}>
            {formatMoney(allocationCheck.totalMinor)}
          </Text>
        </View>
        <ActionButton
          label={saving ? "Saving receipt…" : "Save payment receipt"}
          busy={saving}
          disabled={saving}
          onPress={() => void save()}
          testID="save-payment"
        />
      </BottomActionBar>
    </View>
  );
}
