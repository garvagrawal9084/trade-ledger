import { router, Stack, usePreventRemove } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { DocumentHero } from "@/components/ui/document-hero";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import { SummaryCard, SummaryRow } from "@/components/ui/summary-card";
import { driversApi } from "@/features/drivers/api";
import type { MasterRecord } from "@/features/master-data/api";
import { productsApi, type Product } from "@/features/products/api";
import { currentBusinessDate, formatBusinessDate } from "@/features/purchases/business-date";
import { BusinessDateField } from "@/features/purchases/business-date-field";
import { CatalogPicker } from "@/features/purchases/catalog-picker";
import { errorMessage } from "@/services/api";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";
import {
  computeDispatchTotals,
  computeSettledTotals,
  createDispatchLine,
  emptyDispatchDraft,
  newDispatchIdempotencyKey,
  previewDispatchLine,
  previewSettledLine,
  validateDispatchDraft,
  type DriverDispatchDraft,
  type DriverSaleLineInput,
} from "./draft";
import {
  createDriverSale,
  createEditDraftFromDetail,
  editDriverSale,
  type DriverSaleDetail,
} from "./driver-sale-api";

type Stage = "form" | "driver" | "products" | "review" | "saved";
const addIcon = { ios: "plus", android: "add", web: "add" } as const;
const removeIcon = { ios: "trash", android: "delete_outline", web: "delete_outline" } as const;

function confirmAction(title: string, message: string, action: string, onConfirm: () => void) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`${title}\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: action, style: "destructive", onPress: onConfirm },
  ]);
}

type Props =
  | { mode: "create"; initialSale?: undefined }
  | { mode: "edit"; initialSale: DriverSaleDetail };

export function DispatchFormScreen({ mode, initialSale }: Props) {
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const isEdit = mode === "edit";
  const isFinalizedEdit = isEdit && initialSale.status === "finalized";
  const [initialDate] = useState(() => (isEdit ? initialSale.businessDate : currentBusinessDate()));
  const [initialSnapshot] = useState<DriverDispatchDraft>(() =>
    isEdit ? createEditDraftFromDetail(initialSale) : emptyDispatchDraft(initialDate),
  );
  const [draft, setDraft] = useState<DriverDispatchDraft>(() =>
    isEdit ? createEditDraftFromDetail(initialSale) : emptyDispatchDraft(initialDate),
  );
  const [stage, setStage] = useState<Stage>("form");
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<DriverSaleDetail | null>(null);
  const lock = useRef(false);
  const [requestId] = useState(newDispatchIdempotencyKey);

  const validation = validateDispatchDraft(draft, {
    requireReturned: isFinalizedEdit,
    requireReason: isFinalizedEdit,
  });

  let dispatchTotals: ReturnType<typeof computeDispatchTotals> | null = null;
  let settledTotals: ReturnType<typeof computeSettledTotals> | null = null;
  let totalsError: string | null = null;
  if (validation.valid) {
    try {
      if (isFinalizedEdit) settledTotals = computeSettledTotals(draft);
      else dispatchTotals = computeDispatchTotals(draft);
    } catch (error) {
      totalsError = error instanceof Error ? error.message : "Invalid invoice totals.";
    }
  }

  const dirty = isEdit
    ? JSON.stringify(draft) !== JSON.stringify(initialSnapshot)
    : draft.businessDate !== initialDate || draft.driver !== null || draft.lines.length > 0;

  const disablePrevention = usePreventRemove(
    stage !== "saved" && (dirty || stage !== "form"),
    ({ repeat }) => {
      if (lock.current) return;
      if (stage !== "form") {
        setStage("form");
        return;
      }
      confirmAction(
        isEdit ? "Discard changes?" : "Discard dispatch?",
        isEdit
          ? "Your edits to this invoice will not be saved."
          : "All unsaved driver and product details will be lost.",
        "Discard",
        () => {
          setDraft(initialSnapshot);
          repeat();
        },
      );
    },
  );

  function selectDriver(driver: MasterRecord) {
    setDraft(previous => ({ ...previous, driver: { id: driver.id, name: driver.name } }));
    setStage("form");
  }

  function addProduct(product: Product) {
    const line = createDispatchLine(product);
    setDraft(previous =>
      previous.lines.some(item => item.productId === line.productId)
        ? previous
        : { ...previous, lines: [...previous.lines, line] },
    );
  }

  function updateLine(productId: string, changes: Partial<DriverSaleLineInput>) {
    setDraft(previous => ({
      ...previous,
      lines: previous.lines.map(item =>
        item.productId === productId ? { ...item, ...changes } : item,
      ),
    }));
  }

  function removeLine(line: DriverSaleLineInput) {
    const remove = () => {
      setDraft(previous => ({
        ...previous,
        lines: previous.lines.filter(item => item.productId !== line.productId),
      }));
    };
    if (line.dispatchedQuantity.trim() !== "") {
      confirmAction("Remove product?", `Remove ${line.productName} from this invoice?`, "Remove", remove);
    } else {
      remove();
    }
  }

  function fillZeroReturns() {
    setDraft(previous => ({
      ...previous,
      lines: previous.lines.map(line => ({ ...line, returnedQuantity: line.returnedQuantity.trim() === "" ? "0" : line.returnedQuantity })),
    }));
  }

  function checkForm() {
    setShowErrors(true);
    return validation.valid && (isFinalizedEdit ? !!settledTotals : !!dispatchTotals);
  }

  function review() {
    if (checkForm()) setStage("review");
  }

  async function submit() {
    if (!checkForm() || lock.current) return;
    lock.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      if (isEdit) {
        const totals = isFinalizedEdit ? settledTotals! : dispatchTotals!;
        const updated = await editDriverSale(
          initialSale.id,
          initialSale.version,
          draft,
          initialSale.status === "finalized" ? "finalized" : "dispatched",
          totals,
        );
        setSaved(updated);
        setStage("saved");
        disablePrevention();
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/sales/dispatches/[id]", params: { id: updated.id } });
      } else {
        const created = await createDriverSale(draft, dispatchTotals!, requestId);
        setSaved(created);
        setStage("saved");
      }
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  if (stage === "driver") {
    return (
      <>
        <Stack.Screen options={{ title: "Select delivery driver" }} />
        <CatalogPicker
          key="drivers"
          api={driversApi}
          singular="driver"
          plural="drivers"
          selectedIds={draft.driver ? [draft.driver.id] : []}
          onSelect={selectDriver}
          onClose={() => setStage("form")}
          onCreate={() => router.push("/sales/drivers/new")}
          closeLabel="Back to dispatch"
        />
      </>
    );
  }

  if (stage === "products") {
    return (
      <>
        <Stack.Screen options={{ title: "Add bread & products" }} />
        <CatalogPicker
          key="products"
          api={productsApi}
          singular="product"
          plural="products"
          selectedIds={draft.lines.map(line => line.productId)}
          details={product =>
            `${formatMoney(product.defaultSalePriceMinor, product.currency)}${product.unit ? ` / ${product.unit}` : ""}`
          }
          multiple
          onSelect={addProduct}
          onClose={() => setStage("form")}
          onCreate={() => router.push("/purchases/products/new")}
        />
      </>
    );
  }

  if (stage === "saved" && saved && !isEdit) {
    return (
      <>
        <Stack.Screen options={{ title: "Dispatch saved" }} />
        <ScrollView
          className="flex-1 bg-canvas dark:bg-canvas-dark"
          contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pt-4"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
          contentInsetAdjustmentBehavior="automatic"
        >
          <DocumentHero
            eyebrow="Dispatch created"
            title={saved.dispatchNumber}
            subtitle={saved.driverName}
            statusLabel="Dispatched"
            metricLabel="Gross dispatch value"
            metricValue={formatMoney(saved.grossTotalMinor ?? 0)}
            celebrate
            tone="sky"
            meta={[
              { label: "Date", value: formatBusinessDate(saved.businessDate), tabular: true },
              { label: "Items", value: String(saved.items.length), tabular: true },
            ]}
          />

          <View
            className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
            style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
          >
            {saved.items.map((item, index) => (
              <View
                key={item.productId}
                className={`flex-row items-center justify-between gap-3 px-4 py-3 ${
                  index < saved.items.length - 1 ? "border-b border-line dark:border-line-dark" : ""
                }`}
              >
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="text-sm font-semibold text-ink dark:text-ink-dark">
                    {item.productName}
                  </Text>
                  <Text className="text-xs text-muted dark:text-muted-dark" style={tabularNums}>
                    {item.dispatchedQuantity} {item.unit ?? "units"} × {formatMoney(item.saleUnitPriceMinor)}
                  </Text>
                </View>
                <Text className="text-sm font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                  {formatMoney(item.grossAmountMinor ?? 0)}
                </Text>
              </View>
            ))}
          </View>

          <View className="gap-3">
            <ActionButton
              label="Open dispatch & settle returns"
              onPress={() => {
                disablePrevention();
                router.replace({ pathname: "/sales/dispatches/[id]", params: { id: saved.id } });
              }}
            />
            <ActionButton
              label="Done"
              secondary
              onPress={() => {
                disablePrevention();
                router.replace("/sales/dispatches");
              }}
            />
          </View>
        </ScrollView>
      </>
    );
  }

  const activeTotalMinor = isFinalizedEdit
    ? settledTotals?.netSalesTotalMinor
    : dispatchTotals?.grossTotalMinor;

  if (stage === "review") {
    return (
      <View className="flex-1 bg-canvas dark:bg-canvas-dark">
        <Stack.Screen options={{ title: isEdit ? "Review invoice edits" : "Review dispatch" }} />
        <ScrollView
          className="flex-1"
          contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4"
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
        >
          <DocumentHero
            eyebrow={isEdit ? `Edit ${initialSale.dispatchNumber}` : "Review dispatch"}
            title={draft.driver?.name ?? "Driver"}
            subtitle={formatBusinessDate(draft.businessDate)}
            statusLabel={isFinalizedEdit ? "Finalized" : "Dispatched"}
            metricLabel={isFinalizedEdit ? "Updated net sales" : "Gross dispatch value"}
            metricValue={activeTotalMinor !== undefined ? formatMoney(activeTotalMinor) : undefined}
            tone={isFinalizedEdit ? "emerald" : "sky"}
            meta={[
              { label: "Items", value: String(draft.lines.length), tabular: true },
              ...(isEdit ? [{ label: "Ref", value: initialSale.dispatchNumber, tabular: true }] : []),
            ]}
          />

          <View
            className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
            style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
          >
            {draft.lines.map((line, index) => {
              const settledPreview = isFinalizedEdit ? previewSettledLine(line) : null;
              const dispatchPreview = !isFinalizedEdit ? previewDispatchLine(line) : null;
              return (
                <View
                  key={line.productId}
                  className={`flex-row items-start justify-between gap-3 px-4 py-3 ${
                    index < draft.lines.length - 1 ? "border-b border-line dark:border-line-dark" : ""
                  }`}
                >
                  <View className="min-w-0 flex-1 gap-0.5">
                    <Text className="text-sm font-semibold text-ink dark:text-ink-dark">
                      {line.productName}
                    </Text>
                    <Text className="text-xs text-muted dark:text-muted-dark" style={tabularNums}>
                      Dispatched {line.dispatchedQuantity} {line.unit ?? "units"} × ₹{line.saleUnitPrice}
                    </Text>
                    {settledPreview ? (
                      <Text className="text-xs text-muted dark:text-muted-dark" style={tabularNums}>
                        Returned {settledPreview.returnedQuantity} · Sold {settledPreview.soldQuantity}
                      </Text>
                    ) : null}
                  </View>
                  <Text className="text-sm font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                    {settledPreview
                      ? formatMoney(settledPreview.netSalesAmountMinor)
                      : dispatchPreview
                        ? formatMoney(dispatchPreview.grossAmountMinor)
                        : "—"}
                  </Text>
                </View>
              );
            })}
          </View>

          {isFinalizedEdit && settledTotals ? (
            <SummaryCard
              title="Updated invoice summary"
              totalLabel="Net sales"
              totalValue={formatMoney(settledTotals.netSalesTotalMinor)}
            >
              <SummaryRow label="Gross dispatch" value={formatMoney(settledTotals.grossTotalMinor)} />
              <SummaryRow
                label="Returned value"
                value={settledTotals.returnTotalMinor > 0 ? `−${formatMoney(settledTotals.returnTotalMinor)}` : formatMoney(0)}
                tone={settledTotals.returnTotalMinor > 0 ? "accent" : "default"}
              />
            </SummaryCard>
          ) : dispatchTotals ? (
            <SummaryCard
              title="Dispatch summary"
              totalLabel="Gross dispatch value"
              totalValue={formatMoney(dispatchTotals.grossTotalMinor)}
            >
              <SummaryRow label="Return confirmation" value="Pending" tone="warning" />
            </SummaryCard>
          ) : null}

          {draft.reason.trim() ? (
            <FormSection title="Edit reason">
              <Text className="text-sm leading-5 text-ink dark:text-ink-dark">{draft.reason.trim()}</Text>
            </FormSection>
          ) : null}

          {saveError ? (
            <View
              className="rounded-2xl border border-danger bg-dangersoft px-4 py-3 dark:border-danger-dark dark:bg-dangersoft-dark"
              style={{ borderCurve: "continuous" }}
            >
              <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">
                {saveError}
              </Text>
            </View>
          ) : null}
        </ScrollView>

        <BottomActionBar>
          <ActionButton
            label={saving ? "Saving…" : isEdit ? "Save invoice changes" : "Save dispatch"}
            onPress={() => void submit()}
            busy={saving}
            disabled={activeTotalMinor === undefined}
            testID="confirm-save-dispatch"
          />
          <ActionButton
            label="Continue editing"
            secondary
            compact
            disabled={saving}
            onPress={() => setStage("form")}
          />
        </BottomActionBar>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <Stack.Screen
        options={{
          title: isEdit ? `Edit ${initialSale.dispatchNumber}` : "New driver dispatch",
        }}
      />
      <ScrollView
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <FormSection title="Dispatch details">
          <BusinessDateField
            label="Dispatch date"
            value={draft.businessDate}
            onChange={businessDate => setDraft(previous => ({ ...previous, businessDate }))}
            error={showErrors ? validation.businessDate : undefined}
            testID="dispatch-date"
          />

          <View className="gap-2">
            <Text className="text-sm font-semibold text-ink dark:text-ink-dark">Delivery driver</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={draft.driver ? `Driver ${draft.driver.name}. Change driver` : "Choose delivery driver"}
              onPress={() => setStage("driver")}
              testID="choose-driver"
              className="min-h-12 flex-row items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 active:opacity-80 dark:border-line-dark dark:bg-surface-dark"
              style={{ borderCurve: "continuous" }}
            >
              <Text
                className={`flex-1 text-base ${
                  draft.driver ? "font-semibold text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                }`}
              >
                {draft.driver?.name ?? "Select a delivery driver"}
              </Text>
              <Text className="text-xs font-semibold text-accent dark:text-accent-dark">
                {draft.driver ? "Change" : "Choose"}
              </Text>
            </Pressable>
            {showErrors && validation.driver ? (
              <Text accessibilityRole="alert" className="text-xs font-medium text-danger dark:text-danger-dark">
                {validation.driver}
              </Text>
            ) : null}
          </View>
        </FormSection>

        <View className="gap-3">
          <View className="flex-row items-center justify-between gap-3 px-1">
            <Text
              className="text-xs font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
              accessibilityRole="header"
            >
              Products ({draft.lines.length})
            </Text>
            <View className="flex-row items-center gap-2">
              {isFinalizedEdit && draft.lines.length > 0 ? (
                <ActionButton
                  label="0 returns"
                  compact
                  secondary
                  onPress={fillZeroReturns}
                />
              ) : null}
              <ActionButton
                label="Add products"
                compact
                subtle
                icon={addIcon}
                onPress={() => setStage("products")}
                testID="choose-dispatch-products"
              />
            </View>
          </View>

          {!draft.lines.length ? (
            <View
              className="rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
              style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
            >
              <Text className="text-sm leading-5 text-muted dark:text-muted-dark">
                Add the bread and other catalog items loaded onto this driver&apos;s vehicle.
              </Text>
            </View>
          ) : null}

          {showErrors && validation.products ? (
            <Text accessibilityRole="alert" className="px-1 text-xs font-medium text-danger dark:text-danger-dark">
              {validation.products}
            </Text>
          ) : null}

          {draft.lines.map(line => {
            const lineErrors = showErrors ? validation.lines[line.productId] : undefined;
            const settledPreview = isFinalizedEdit ? previewSettledLine(line) : null;
            const dispatchPreview = !isFinalizedEdit ? previewDispatchLine(line) : null;
            return (
              <View
                key={line.productId}
                className="gap-3 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
                style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
              >
                <View className="flex-row items-start justify-between gap-3">
                  <View className="min-w-0 flex-1 gap-0.5">
                    <Text className="text-base font-bold text-ink dark:text-ink-dark">
                      {line.productName}
                    </Text>
                    <Text className="text-xs text-muted dark:text-muted-dark">
                      Unit: {line.unit ?? "units"}
                    </Text>
                  </View>
                  <ActionButton
                    label="Remove"
                    accessibilityLabel={`Remove ${line.productName}`}
                    destructive
                    compact
                    icon={removeIcon}
                    onPress={() => removeLine(line)}
                  />
                </View>

                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <FormField
                      label="Dispatched qty"
                      value={line.dispatchedQuantity}
                      onChangeText={dispatchedQuantity => updateLine(line.productId, { dispatchedQuantity })}
                      placeholder="0"
                      keyboardType="decimal-pad"
                      error={lineErrors?.dispatchedQuantity}
                      testID={`dispatch-qty-${line.productId}`}
                    />
                  </View>
                  <View className="flex-1">
                    <FormField
                      label="Sale price (₹)"
                      value={line.saleUnitPrice}
                      onChangeText={saleUnitPrice => updateLine(line.productId, { saleUnitPrice })}
                      placeholder="0.00"
                      keyboardType="decimal-pad"
                      error={lineErrors?.saleUnitPrice}
                      testID={`dispatch-price-${line.productId}`}
                    />
                  </View>
                </View>

                {isFinalizedEdit ? (
                  <FormField
                    label="Returned qty (good unsold)"
                    value={line.returnedQuantity}
                    onChangeText={returnedQuantity => updateLine(line.productId, { returnedQuantity })}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    hint="Enter 0 explicitly if every unit was sold."
                    error={lineErrors?.returnedQuantity}
                    testID={`dispatch-returned-${line.productId}`}
                  />
                ) : null}

                <View className="flex-row items-center justify-between gap-3 border-t border-line pt-3 dark:border-line-dark">
                  <Text className="text-xs text-muted dark:text-muted-dark" style={tabularNums}>
                    {settledPreview
                      ? `Sold ${settledPreview.soldQuantity} ${line.unit ?? "units"} · Return ${formatMoney(settledPreview.returnAmountMinor)}`
                      : dispatchPreview
                        ? "Gross dispatch value"
                        : "Enter quantity & price"}
                  </Text>
                  <Text className="text-sm font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                    {settledPreview
                      ? formatMoney(settledPreview.netSalesAmountMinor)
                      : dispatchPreview
                        ? formatMoney(dispatchPreview.grossAmountMinor)
                        : "—"}
                  </Text>
                </View>
              </View>
            );
          })}

          {draft.lines.length > 0 ? (
            <ActionButton
              label="Add another product"
              secondary
              icon={addIcon}
              onPress={() => setStage("products")}
            />
          ) : null}
        </View>

        {isEdit ? (
          <FormSection title={isFinalizedEdit ? "Correction reason (required)" : "Correction note (optional)"}>
            <FormField
              label={isFinalizedEdit ? "Reason for editing finalized invoice" : "Note"}
              value={draft.reason}
              onChangeText={reason => setDraft(previous => ({ ...previous, reason }))}
              placeholder={
                isFinalizedEdit
                  ? "e.g. Recounted returned bread at depot"
                  : "e.g. Driver loaded 5 extra packets"
              }
              maxLength={500}
              multiline
              error={showErrors ? validation.reason : undefined}
              testID="edit-reason"
            />
          </FormSection>
        ) : null}

        {isFinalizedEdit && settledTotals ? (
          <SummaryCard
            title="Updated invoice summary"
            totalLabel="Net sales"
            totalValue={formatMoney(settledTotals.netSalesTotalMinor)}
          >
            <SummaryRow label="Gross dispatch" value={formatMoney(settledTotals.grossTotalMinor)} />
            <SummaryRow
              label="Returned value"
              value={settledTotals.returnTotalMinor > 0 ? `−${formatMoney(settledTotals.returnTotalMinor)}` : formatMoney(0)}
              tone={settledTotals.returnTotalMinor > 0 ? "accent" : "default"}
            />
          </SummaryCard>
        ) : dispatchTotals ? (
          <SummaryCard
            title="Dispatch summary"
            totalLabel="Gross dispatch value"
            totalValue={formatMoney(dispatchTotals.grossTotalMinor)}
          >
            <SummaryRow label="Status on save" value="Pending return confirmation" tone="warning" />
          </SummaryCard>
        ) : null}

        {showErrors && totalsError ? (
          <Text accessibilityRole="alert" className="px-1 text-xs font-medium text-danger dark:text-danger-dark">
            {totalsError}
          </Text>
        ) : null}
        {saveError ? (
          <View
            className="rounded-2xl border border-danger bg-dangersoft px-4 py-3 dark:border-danger-dark dark:bg-dangersoft-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">
              {saveError}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <BottomActionBar>
        {activeTotalMinor !== undefined ? (
          <View className="flex-row items-center justify-between gap-3 px-1 pb-1">
            <Text className="text-xs font-medium text-muted dark:text-muted-dark" style={tabularNums}>
              {draft.driver?.name ?? "No driver"} · {draft.lines.length}{" "}
              {draft.lines.length === 1 ? "item" : "items"}
            </Text>
            <Text className="text-lg font-bold tracking-tight text-accent dark:text-accent-dark" style={tabularNums}>
              {formatMoney(activeTotalMinor)}
            </Text>
          </View>
        ) : null}
        <View className="flex-row gap-3">
          <ActionButton
            label="Review"
            secondary
            onPress={review}
            testID="review-dispatch"
          />
          <ActionButton
            label={saving ? "Saving…" : isEdit ? "Save changes" : "Save dispatch"}
            onPress={() => void submit()}
            busy={saving}
            testID="save-dispatch"
            style={{ flex: 1 }}
          />
        </View>
      </BottomActionBar>
    </View>
  );
}
