import { router, Stack, useLocalSearchParams, usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import { StatePanel } from "@/components/ui/state-panel";
import { SummaryCard, SummaryRow } from "@/components/ui/summary-card";
import type { MasterRecord } from "@/features/master-data/api";
import { currentBusinessDate, formatBusinessDate, isBusinessDate } from "@/features/purchases/business-date";
import { BusinessDateField } from "@/features/purchases/business-date-field";
import { CatalogPicker } from "@/features/purchases/catalog-picker";
import { sumMinorAmounts } from "@/features/sales/calculations";
import {
  createDamageHandover,
  listPendingDamage,
  type PendingDamageLine,
} from "@/features/sales/damage-handover-api";
import { suppliersApi } from "@/features/suppliers/api";
import { errorMessage } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney, parseMoneyMinor } from "@/utils/money";
import { formatDamageUnitLabel, parseQuantity, quantityAtMost } from "@/utils/quantity";

type LineDraft = {
  selected: boolean;
  quantity: string;
  credit: string;
};

function lineKey(line: Pick<PendingDamageLine, "driverSaleId" | "productId">) {
  return `${line.driverSaleId}:${line.productId}`;
}

export default function NewDamageHandoverScreen() {
  const params = useLocalSearchParams<{ driverSaleId?: string }>();
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const [businessDate, setBusinessDate] = useState(currentBusinessDate);
  const [supplier, setSupplier] = useState<Pick<MasterRecord, "id" | "name"> | null>(null);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [choosingSupplier, setChoosingSupplier] = useState(false);

  const [pending, setPending] = useState<PendingDamageLine[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({});
  const [showErrors, setShowErrors] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const [savedDone, setSavedDone] = useState(false);
  const [requestId] = useState(
    () => `handover-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`,
  );

  useEffect(() => {
    const controller = new AbortController();
    listPendingDamage(1, { limit: 100 }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setLoadError(null);
        setPending(result.data);
        setDrafts(previous => {
          const next = { ...previous };
          for (const line of result.data) {
            const key = lineKey(line);
            if (!next[key]) {
              const preselect = Boolean(params.driverSaleId && line.driverSaleId === params.driverSaleId);
              next[key] = {
                selected: preselect,
                quantity: line.remainingQuantity,
                credit: "0",
              };
            }
          }
          return next;
        });
      })
      .catch(failure => {
        if (!controller.signal.aborted) setLoadError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [params.driverSaleId, reload]);

  const selectedLines = (pending ?? []).filter(line => drafts[lineKey(line)]?.selected);
  const dirty = !savedDone && (supplier !== null || reference.trim() !== "" || notes.trim() !== "" || selectedLines.length > 0);

  const disablePrevention = usePreventRemove(dirty || choosingSupplier, ({ repeat }) => {
    if (lock.current) return;
    if (choosingSupplier) {
      setChoosingSupplier(false);
      return;
    }
    const discard = () => repeat();
    if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
      if (window.confirm("Discard damage handover?\nAll unsaved handover details will be lost.")) discard();
      return;
    }
    Alert.alert("Discard handover?", "All unsaved handover details will be lost.", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: discard },
    ]);
  });

  if (choosingSupplier) {
    return (
      <>
        <Stack.Screen options={{ title: "Select supplier" }} />
        <CatalogPicker
          key="handover-suppliers"
          api={suppliersApi}
          singular="supplier"
          plural="suppliers"
          selectedIds={supplier ? [supplier.id] : []}
          onSelect={record => {
            setSupplier({ id: record.id, name: record.name });
            setChoosingSupplier(false);
          }}
          onClose={() => setChoosingSupplier(false)}
          onCreate={() => router.push("/purchases/suppliers/new")}
          closeLabel="Back to handover"
        />
      </>
    );
  }

  let totalCreditMinor: number | null = 0;
  let allValid = isBusinessDate(businessDate) && supplier !== null && selectedLines.length > 0;
  const parsedItems: { driverSaleId: string; productId: string; quantity: string; creditMinor: number }[] = [];
  for (const line of selectedLines) {
    const draft = drafts[lineKey(line)];
    const qty = parseQuantity(draft?.quantity ?? "");
    const credit = parseMoneyMinor(draft?.credit ?? "");
    if (qty === null || qty === "0" || !quantityAtMost(qty, line.remainingQuantity) || credit === null) {
      allValid = false;
      totalCreditMinor = null;
      continue;
    }
    parsedItems.push({
      driverSaleId: line.driverSaleId,
      productId: line.productId,
      quantity: qty,
      creditMinor: credit,
    });
  }
  if (allValid && totalCreditMinor !== null) {
    try {
      totalCreditMinor = sumMinorAmounts(parsedItems.map(item => item.creditMinor));
    } catch {
      allValid = false;
      totalCreditMinor = null;
    }
  }

  async function save() {
    setShowErrors(true);
    setSaveError(null);
    if (!allValid || !supplier || lock.current) return;
    lock.current = true;
    setSaving(true);
    try {
      const created = await createDamageHandover({
        businessDate,
        supplierId: supplier.id,
        idempotencyKey: requestId,
        reference,
        notes,
        items: parsedItems,
      });
      useLedgerStore.getState().markReportsDirty();
      setSavedDone(true);
      disablePrevention();
      router.replace({ pathname: "/sales/damage-handovers/[id]", params: { id: created.id } });
    } catch (failure) {
      setSaveError(errorMessage(failure));
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <Stack.Screen options={{ title: "New damage handover" }} />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pt-4 sm:px-6"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
      >
        <FormSection title="Handover details">
          <BusinessDateField
            label="Handover date"
            value={businessDate}
            onChange={setBusinessDate}
            error={showErrors && !isBusinessDate(businessDate) ? "Enter a valid handover date." : undefined}
            testID="handover-date"
          />

          <View className="gap-2">
            <Text className="text-body font-semibold text-ink dark:text-ink-dark">Supplier</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setChoosingSupplier(true)}
              testID="choose-handover-supplier"
              className="min-h-14 flex-row items-center justify-between gap-4 rounded-xl border border-line bg-canvas px-4 py-2 active:opacity-80 dark:border-line-dark dark:bg-canvas-dark"
              style={{ borderCurve: "continuous" }}
            >
              <Text
                className={`flex-1 text-body ${
                  supplier ? "font-semibold text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                }`}
              >
                {supplier?.name ?? "Select a supplier"}
              </Text>
              <Text className="text-meta font-semibold text-accent dark:text-accent-dark">
                {supplier ? "Change" : "Choose"}
              </Text>
            </Pressable>
            {showErrors && !supplier ? (
              <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
                Select an active supplier to credit.
              </Text>
            ) : null}
          </View>

          <FormField
            label="Supplier ref / gate pass (optional)"
            value={reference}
            onChangeText={setReference}
            placeholder="e.g. Return slip #42"
            maxLength={200}
          />
          <FormField
            label="Notes (optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Add any handover remarks"
            maxLength={500}
            multiline
          />
        </FormSection>

        <View className="gap-4">
          <Text
            accessibilityRole="header"
            className="px-1 text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
          >
            Pending damaged returns ({selectedLines.length} selected)
          </Text>

          {!pending && loadError ? (
            <StatePanel
              kind="error"
              title="Unable to load pending damaged returns"
              message={loadError}
              actionLabel="Try again"
              onAction={() => { setLoadError(null); setReload(value => value + 1); }}
            />
          ) : !pending ? (
            <StatePanel kind="loading" title="Loading pending damaged returns…" />
          ) : pending.length === 0 ? (
            <StatePanel
              title="No pending damaged returns"
              message="When drivers return damaged bread from retailers and their dispatches are finalized, those lines will appear here."
              icon={{ ios: "checkmark.seal.fill", android: "verified", web: "verified" }}
              tone="emerald"
            />
          ) : (
            pending.map(line => {
              const key = lineKey(line);
              const draft = drafts[key] ?? { selected: false, quantity: line.remainingQuantity, credit: "0" };
              const unitText = line.piecesPerCrate != null
                ? formatDamageUnitLabel(line.unit, line.piecesPerCrate)
                : (line.unit ?? "units");
              const qty = parseQuantity(draft.quantity);
              const credit = parseMoneyMinor(draft.credit);
              const qtyError = showErrors && draft.selected
                ? qty === null || qty === "0"
                  ? "Enter qty > 0."
                  : !quantityAtMost(qty, line.remainingQuantity)
                    ? `Max ${line.remainingQuantity} ${unitText}.`
                    : undefined
                : undefined;
              const creditError = showErrors && draft.selected && credit === null
                ? "Enter a valid credit amount."
                : undefined;

              return (
                <View
                  key={key}
                  className={`gap-4 rounded-2xl border p-4 ${
                    draft.selected
                      ? "border-accentborder bg-accenttint dark:border-accentborder-dark dark:bg-accenttint-dark"
                      : "border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
                  }`}
                  style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
                >
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: draft.selected }}
                    onPress={() =>
                      setDrafts(previous => ({
                        ...previous,
                        [key]: { ...draft, selected: !draft.selected },
                      }))
                    }
                    className="flex-row items-start justify-between gap-4"
                  >
                    <View className="min-w-0 flex-1 gap-1">
                      <Text className="text-body font-bold text-ink dark:text-ink-dark">
                        {line.productName}
                      </Text>
                      <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                        {line.dispatchNumber} · {line.driverName} · {formatBusinessDate(line.dispatchBusinessDate)}
                      </Text>
                      <Text className="text-meta text-warning dark:text-warning-dark" style={tabularNums}>
                        Available: {line.remainingQuantity} {unitText} (of {line.damagedQuantity} damaged)
                      </Text>
                    </View>
                    <Text className="text-meta font-bold text-accent dark:text-accent-dark">
                      {draft.selected ? "Selected" : "Select"}
                    </Text>
                  </Pressable>

                  {draft.selected ? (
                    <View className="flex-row gap-4 border-t border-line pt-4 dark:border-line-dark">
                      <View className="flex-1">
                        <FormField
                          label={`Handover qty (${unitText})`}
                          value={draft.quantity}
                          onChangeText={quantity =>
                            setDrafts(previous => ({
                              ...previous,
                              [key]: { ...draft, quantity },
                            }))
                          }
                          keyboardType="decimal-pad"
                          error={qtyError}
                        />
                      </View>
                      <View className="flex-1">
                        <FormField
                          label="Supplier credit (₹)"
                          value={draft.credit}
                          onChangeText={creditValue =>
                            setDrafts(previous => ({
                              ...previous,
                              [key]: { ...draft, credit: creditValue },
                            }))
                          }
                          keyboardType="decimal-pad"
                          error={creditError}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}

          {showErrors && selectedLines.length === 0 && pending && pending.length > 0 ? (
            <Text accessibilityRole="alert" className="px-1 text-meta font-medium text-danger dark:text-danger-dark">
              Select at least one damaged return line.
            </Text>
          ) : null}
        </View>

        <SummaryCard
          title="Credit summary"
          totalLabel="Credit added to supplier balance"
          totalValue={totalCreditMinor !== null ? formatMoney(totalCreditMinor) : "Check lines"}
          footer={
            <Text className="text-meta text-muted dark:text-muted-dark">
              Credit is added immediately to the supplier&apos;s balance and can be applied on future purchase invoices. Enter ₹0 to clear damaged stock without credit.
            </Text>
          }
        >
          <SummaryRow label="Selected lines" value={String(selectedLines.length)} />
        </SummaryCard>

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
        <ActionButton
          label={saving ? "Saving…" : "Record damage handover"}
          busy={saving}
          disabled={saving || !pending || pending.length === 0}
          onPress={() => void save()}
          testID="save-damage-handover"
        />
      </BottomActionBar>
    </View>
  );
}
