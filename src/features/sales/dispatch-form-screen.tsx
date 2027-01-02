import { router, Stack, useFocusEffect, usePreventRemove } from "expo-router";
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { DocumentHero } from "@/components/ui/document-hero";
import { FormField } from "@/components/ui/form-field";
import { FormSection } from "@/components/ui/form-section";
import { SummaryCard, SummaryRow } from "@/components/ui/summary-card";
import { areasApi } from "@/features/areas/api";
import { driversApi } from "@/features/drivers/api";
import type { MasterRecord } from "@/features/master-data/api";
import { catalogPollMs } from "@/features/master-data/catalog-cache";
import { productsApi, type Product } from "@/features/products/api";
import { currentBusinessDate, formatBusinessDate } from "@/features/purchases/business-date";
import { BusinessDateField } from "@/features/purchases/business-date-field";
import { CatalogPicker } from "@/features/purchases/catalog-picker";
import { useReport } from "@/features/reports/use-report";
import { getStock, stockKey, stockUnitLabel } from "@/features/stock/stock-api";
import { errorMessage } from "@/services/api";
import { useLedgerStore } from "@/stores/ledger-store";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney, moneyInput, parseMoneyMinor } from "@/utils/money";
import { cratePriceMinor, formatCrateBreakdown, formatDamageUnitLabel, quantityAtMost } from "@/utils/quantity";
import { StatusBadge } from "@/components/ui/status-badge";
import { loadActiveAreaPriceMap, pricesForArea } from "./area-pricing-api";
import {
  computeDispatchTotals,
  computeSettledTotals,
  createDispatchLine,
  emptyDispatchDraft,
  newDispatchIdempotencyKey,
  previewDispatchLine,
  previewSettledLine,
  resolveDispatchLineQuantity,
  validateDispatchDraft,
  type DriverDispatchDraft,
  type DriverSaleLineInput,
  type DriverSaleLinePriceSource,
} from "./draft";
import {
  createDriverSale,
  createEditDraftFromDetail,
  editDriverSale,
  type DriverSaleDetail,
} from "./driver-sale-api";

type Stage = "form" | "driver" | "area" | "products" | "review" | "saved";
type AreaPriceState = {
  areaId: string;
  reload: number;
  revision: number;
  prices: Map<string, number> | null;
  error: string | null;
};
const subscribeToNothing = () => () => {};
const zeroRevision = () => 0;
const addIcon = { ios: "plus", android: "add", web: "add" } as const;
const removeIcon = { ios: "trash", android: "delete_outline", web: "delete_outline" } as const;

function priceSourceLabel(source?: DriverSaleLinePriceSource) {
  if (source === "area") return "Area price";
  if (source === "manual") return "Custom price";
  if (source === "saved") return "Saved price";
  return "Default price";
}

function applyAreaPricesToLines(
  lines: DriverSaleLineInput[],
  prices: Map<string, number>,
  overwriteAll: boolean,
): DriverSaleLineInput[] {
  return lines.map(line => {
    if (!overwriteAll && (line.priceSource === "manual" || line.priceSource === "saved")) {
      return line;
    }
    const areaPrice = prices.get(line.productId);
    if (areaPrice !== undefined) {
      return {
        ...line,
        saleUnitPrice: moneyInput(areaPrice),
        priceSource: "area",
      };
    }
    if (line.defaultSalePriceMinor !== undefined) {
      return {
        ...line,
        saleUnitPrice: moneyInput(line.defaultSalePriceMinor),
        priceSource: "default",
      };
    }
    return line;
  });
}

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
  const [areaReload, setAreaReload] = useState({ manual: 0, periodic: 0 });
  const handledAreaReload = useRef(0);
  const [areaPriceState, setAreaPriceState] = useState<AreaPriceState | null>(null);
  const pendingAreaRefresh = useRef<{ areaId: string; overwriteAll: boolean } | null>(null);
  const lock = useRef(false);
  const [requestId] = useState(newDispatchIdempotencyKey);

  const stock = useReport("dispatch-stock", getStock);
  const stockByProduct = useMemo(() => new Map(stock.error ? [] : (stock.data ?? []).map(row => [stockKey(row.productId, row.unit, null), row])), [stock.data, stock.error]);

  function stockLabel(productId: string, unit: string | null, piecesPerCrate: number | null) {
    const row = stockByProduct.get(stockKey(productId, unit, piecesPerCrate));
    return row ? `On hand: ${row.available} ${stockUnitLabel(row.unit)}` : undefined;
  }

  const selectedAreaId = draft.area?.id ?? null;
  const areaCatalog = useMemo(() => selectedAreaId ? pricesForArea(selectedAreaId).listCache : null, [selectedAreaId]);
  const areaRevision = useSyncExternalStore(
    areaCatalog?.subscribe ?? subscribeToNothing,
    areaCatalog?.getRevision ?? zeroRevision,
    areaCatalog?.getRevision ?? zeroRevision,
  );
  const activeAreaPrices =
    selectedAreaId && areaPriceState?.areaId === selectedAreaId && areaPriceState.reload === areaReload.manual && areaPriceState.revision === areaRevision
      ? areaPriceState.prices
      : null;
  const areaPriceError =
    selectedAreaId && areaPriceState?.areaId === selectedAreaId && areaPriceState.reload === areaReload.manual && areaPriceState.revision === areaRevision
      ? areaPriceState.error
      : null;
  const areaPriceLoading = !!selectedAreaId && activeAreaPrices === null && !areaPriceError;

  useFocusEffect(useCallback(() => {
    if (!areaCatalog || stage === "saved") return;
    const timer = setInterval(() => {
      if (!areaCatalog.get({ search: "", status: "active", page: 1, limit: 1 })?.fresh) {
        setAreaReload(value => ({ ...value, periodic: value.periodic + 1 }));
      }
    }, catalogPollMs);
    return () => clearInterval(timer);
  }, [areaCatalog, stage]));

  useFocusEffect(useCallback(() => {
    if (!selectedAreaId || stage === "saved") return;
    const controller = new AbortController();
    const forced = handledAreaReload.current !== areaReload.manual;
    handledAreaReload.current = areaReload.manual;
    loadActiveAreaPriceMap(selectedAreaId, controller.signal, forced)
      .then(prices => {
        if (controller.signal.aborted) return;
        setAreaPriceState({ areaId: selectedAreaId, reload: areaReload.manual, revision: areaRevision, prices, error: null });
        const pending = pendingAreaRefresh.current;
        if (pending && pending.areaId === selectedAreaId) {
          pendingAreaRefresh.current = null;
          setDraft(previous => ({
            ...previous,
            lines: applyAreaPricesToLines(previous.lines, prices, pending.overwriteAll),
          }));
        }
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        pendingAreaRefresh.current = null;
        setAreaPriceState({
          areaId: selectedAreaId,
          reload: areaReload.manual,
          revision: areaRevision,
          prices: null,
          error: errorMessage(error),
        });
      });
    return () => controller.abort();
  }, [selectedAreaId, areaReload, areaRevision, stage]));

  const requireArea = !isEdit || initialSale.areaId !== null;
  const validation = validateDispatchDraft(draft, {
    requireArea,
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
    : draft.businessDate !== initialDate || draft.driver !== null || draft.area !== null || draft.lines.length > 0;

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

  function applySelectedArea(area: MasterRecord, overwriteAll: boolean) {
    pendingAreaRefresh.current = { areaId: area.id, overwriteAll };
    setDraft(previous => ({
      ...previous,
      area: { id: area.id, name: area.name },
    }));
    setStage("form");
  }

  function selectArea(area: MasterRecord) {
    if (draft.area?.id === area.id) {
      setStage("form");
      return;
    }
    const hasCustomOrSaved = draft.lines.some(
      line => line.priceSource === "manual" || line.priceSource === "saved",
    );
    if (!draft.lines.length || !hasCustomOrSaved) {
      applySelectedArea(area, false);
      return;
    }
    const title = "Update line prices?";
    const message = `Apply ${area.name} selling prices to products already on this dispatch, or keep their current prices?`;
    if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
      applySelectedArea(area, window.confirm(`${title}\n${message}\n\nPress OK to apply area prices, or Cancel to keep current prices.`));
      return;
    }
    Alert.alert(title, message, [
      { text: "Keep current", style: "cancel", onPress: () => {
        pendingAreaRefresh.current = null;
        setDraft(previous => ({ ...previous, area: { id: area.id, name: area.name } }));
        setStage("form");
      } },
      { text: "Apply area prices", onPress: () => applySelectedArea(area, true) },
    ]);
  }

  function addProduct(product: Product) {
    const areaPrice = activeAreaPrices?.get(product.id);
    const line = createDispatchLine(product, areaPrice);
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
      lines: previous.lines.map(line => ({
        ...line,
        returnedQuantity: line.returnedQuantity.trim() === "" ? "0" : line.returnedQuantity,
        damagedQuantity: line.damagedQuantity.trim() === "" ? "0" : line.damagedQuantity,
      })),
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
        useLedgerStore.getState().markReportsDirty();
        setStage("saved");
        disablePrevention();
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/sales/dispatches/[id]", params: { id: updated.id } });
      } else {
        const created = await createDriverSale(draft, dispatchTotals!, requestId);
        setSaved(created);
        useLedgerStore.getState().markReportsDirty();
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

  if (stage === "area") {
    return (
      <>
        <Stack.Screen options={{ title: "Select selling area" }} />
        <CatalogPicker
          key="areas"
          api={areasApi}
          singular="area"
          plural="areas"
          selectedIds={draft.area ? [draft.area.id] : []}
          onSelect={selectArea}
          onClose={() => setStage("form")}
          onCreate={() => router.push("/sales/areas/new")}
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
          details={product => {
            const areaPrice = activeAreaPrices?.get(product.id);
            const effectiveMinor = areaPrice ?? product.defaultSalePriceMinor;
            const source = areaPrice !== undefined ? "Area price" : draft.area ? (areaPriceLoading ? "Loading area price…" : "Default") : "Default";
            const available = stockLabel(product.id, product.unit, product.piecesPerCrate);
            const suffix = available ? ` · ${available}` : "";
            if (product.piecesPerCrate !== null) {
              const crateMinor = cratePriceMinor(effectiveMinor, product.piecesPerCrate);
              return `${formatMoney(effectiveMinor, product.currency)} / pc · ${product.piecesPerCrate} pcs/crate${crateMinor !== null ? ` (${formatMoney(crateMinor, product.currency)}/crate)` : ""} · ${source}${suffix}`;
            }
            return `${formatMoney(effectiveMinor, product.currency)}${product.unit ? ` / ${product.unit}` : ""} · ${source}${suffix}`;
          }}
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
            subtitle={saved.areaName ? `${saved.driverName} · ${saved.areaName}` : saved.driverName}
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
                className={`flex-row items-center justify-between gap-4 px-4 py-4 ${
                  index < saved.items.length - 1 ? "border-b border-line dark:border-line-dark" : ""
                }`}
              >
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                    {item.productName}
                  </Text>
                  <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                    {formatCrateBreakdown({
                      quantity: item.dispatchedQuantity,
                      piecesPerCrate: item.piecesPerCrate,
                      crateCount: item.crateCount,
                      loosePieces: item.loosePieces,
                      unit: item.unit,
                    })} × {formatMoney(item.saleUnitPriceMinor)}
                  </Text>
                </View>
                <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
                  {formatMoney(item.grossAmountMinor ?? 0)}
                </Text>
              </View>
            ))}
          </View>

          <View className="gap-4">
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
          contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4 sm:px-6"
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
        >
          <DocumentHero
            eyebrow={isEdit ? `Edit ${initialSale.dispatchNumber}` : "Review dispatch"}
            title={draft.driver?.name ?? "Driver"}
            subtitle={draft.area ? `${draft.area.name} · ${formatBusinessDate(draft.businessDate)}` : formatBusinessDate(draft.businessDate)}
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
                  className={`flex-row items-start justify-between gap-4 px-4 py-4 ${
                    index < draft.lines.length - 1 ? "border-b border-line dark:border-line-dark" : ""
                  }`}
                >
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body font-semibold text-ink dark:text-ink-dark">
                      {line.productName}
                    </Text>
                    <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                      Dispatched {formatCrateBreakdown({
                        quantity: (settledPreview ?? dispatchPreview)?.dispatchedQuantity ?? line.dispatchedQuantity,
                        piecesPerCrate: line.piecesPerCrate,
                        crateCount: (settledPreview ?? dispatchPreview)?.crateCount ?? null,
                        loosePieces: (settledPreview ?? dispatchPreview)?.loosePieces ?? null,
                        unit: line.unit,
                      })} × ₹{line.saleUnitPrice}
                    </Text>
                    {settledPreview ? (
                      <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                        Good ret {settledPreview.returnedQuantity} · Damaged {settledPreview.damagedQuantity} · Sold {settledPreview.soldQuantity}
                      </Text>
                    ) : null}
                  </View>
                  <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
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
                label="Good returns"
                value={settledTotals.returnTotalMinor > 0 ? `−${formatMoney(settledTotals.returnTotalMinor)}` : formatMoney(0)}
                tone={settledTotals.returnTotalMinor > 0 ? "accent" : "default"}
              />
              <SummaryRow
                label="Damaged returns"
                value={settledTotals.damageReturnTotalMinor > 0 ? `−${formatMoney(settledTotals.damageReturnTotalMinor)}` : formatMoney(0)}
                tone={settledTotals.damageReturnTotalMinor > 0 ? "warning" : "default"}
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
              <Text className="text-body text-ink dark:text-ink-dark">{draft.reason.trim()}</Text>
            </FormSection>
          ) : null}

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
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4 sm:px-6"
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
            <Text className="text-body font-semibold text-ink dark:text-ink-dark">Delivery driver</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={draft.driver ? `Driver ${draft.driver.name}. Change driver` : "Choose delivery driver"}
              onPress={() => setStage("driver")}
              testID="choose-driver"
              className="min-h-14 flex-row items-center justify-between gap-4 rounded-xl border border-line bg-canvas px-4 py-2 active:opacity-80 dark:border-line-dark dark:bg-canvas-dark"
              style={{ borderCurve: "continuous" }}
            >
              <Text
                className={`flex-1 text-body ${
                  draft.driver ? "font-semibold text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                }`}
              >
                {draft.driver?.name ?? "Select a delivery driver"}
              </Text>
              <Text className="text-meta font-semibold text-accent dark:text-accent-dark">
                {draft.driver ? "Change" : "Choose"}
              </Text>
            </Pressable>
            {showErrors && validation.driver ? (
              <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
                {validation.driver}
              </Text>
            ) : null}
          </View>

          <View className="gap-2">
            <Text className="text-body font-semibold text-ink dark:text-ink-dark">Selling area</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={draft.area ? `Area ${draft.area.name}. Change area` : "Choose selling area"}
              onPress={() => setStage("area")}
              testID="choose-area"
              className="min-h-14 flex-row items-center justify-between gap-4 rounded-xl border border-line bg-canvas px-4 py-2 active:opacity-80 dark:border-line-dark dark:bg-canvas-dark"
              style={{ borderCurve: "continuous" }}
            >
              <Text
                className={`flex-1 text-body ${
                  draft.area ? "font-semibold text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                }`}
              >
                {draft.area?.name ?? "Select a selling area"}
              </Text>
              <Text className="text-meta font-semibold text-accent dark:text-accent-dark">
                {draft.area ? "Change" : "Choose"}
              </Text>
            </Pressable>
            {showErrors && validation.area ? (
              <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
                {validation.area}
              </Text>
            ) : null}
            {areaPriceLoading ? (
              <Text className="text-meta text-muted dark:text-muted-dark">
                Loading {draft.area?.name} selling prices…
              </Text>
            ) : null}
            {areaPriceError ? (
              <View className="flex-row items-center justify-between gap-2 rounded-xl border border-danger bg-dangersoft px-4 py-2 dark:border-danger-dark dark:bg-dangersoft-dark">
                <Text accessibilityRole="alert" className="flex-1 text-meta text-danger dark:text-danger-dark">
                  Could not load area prices. Using default sale prices.
                </Text>
                <ActionButton
                  label="Retry"
                  compact
                  secondary
                  onPress={() => setAreaReload(value => ({ ...value, manual: value.manual + 1 }))}
                />
              </View>
            ) : draft.area && activeAreaPrices ? (
              <Text className="text-meta text-muted dark:text-muted-dark">
                {activeAreaPrices.size > 0
                  ? `${activeAreaPrices.size} custom ${activeAreaPrices.size === 1 ? "price" : "prices"} loaded for ${draft.area.name}. Other products use default sale prices.`
                  : `No custom prices set for ${draft.area.name} yet. Products use default sale prices.`}
              </Text>
            ) : null}
          </View>
        </FormSection>

        <View className="gap-4">
          <View className="flex-row items-center justify-between gap-4 px-1">
            <Text
              className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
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
              <Text className="text-body text-muted dark:text-muted-dark">
                Add the bread and other catalog items loaded onto this driver&apos;s vehicle.
              </Text>
            </View>
          ) : null}

          {showErrors && validation.products ? (
            <Text accessibilityRole="alert" className="px-1 text-meta font-medium text-danger dark:text-danger-dark">
              {validation.products}
            </Text>
          ) : null}

          {stock.error ? (
            <View className="flex-row items-center justify-between gap-3 px-1">
              <Text className="flex-1 text-meta text-muted dark:text-muted-dark">Stock availability could not be loaded.</Text>
              <ActionButton label="Retry" compact secondary onPress={stock.refresh} />
            </View>
          ) : null}

          {draft.lines.map(line => {
            const lineErrors = showErrors ? validation.lines[line.productId] : undefined;
            const isCrate = line.piecesPerCrate !== null;
            const resolvedQty = isCrate ? resolveDispatchLineQuantity(line) : null;
            const parsedPriceMinor = parseMoneyMinor(line.saleUnitPrice);
            const perCrateMinor = isCrate && parsedPriceMinor !== null
              ? cratePriceMinor(parsedPriceMinor, line.piecesPerCrate!)
              : null;
            const settledPreview = isFinalizedEdit ? previewSettledLine(line) : null;
            const dispatchPreview = !isFinalizedEdit ? previewDispatchLine(line) : null;
            const unitText = isCrate ? formatDamageUnitLabel(line.unit, line.piecesPerCrate) : (line.unit ?? "units");
            const available = stockLabel(line.productId, line.unit, line.piecesPerCrate);
            const stockRow = stockByProduct.get(stockKey(line.productId, line.unit, line.piecesPerCrate));
            const requested = dispatchPreview?.dispatchedQuantity;
            const exceedsStock = !isEdit && stockRow && requested &&
              (stockRow.available.startsWith("-") || !quantityAtMost(requested, stockRow.available));
            return (
              <View
                key={line.productId}
                className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
                style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
              >
                <View className="flex-row items-start justify-between gap-4">
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body font-bold text-ink dark:text-ink-dark">
                      {line.productName}
                    </Text>
                    <View className="flex-row flex-wrap items-center gap-2">
                      {isCrate ? (
                        <StatusBadge label={`Crate · ${line.piecesPerCrate} pcs/crate`} tone="cobalt" tabular />
                      ) : line.unit ? (
                        <StatusBadge label={`Unit · ${line.unit}`} tone="neutral" />
                      ) : null}
                      <Text className="text-meta text-muted dark:text-muted-dark">
                        {priceSourceLabel(line.priceSource)}
                      </Text>
                    </View>
                    {available ? <Text selectable className="text-meta font-semibold text-muted dark:text-muted-dark" style={tabularNums}>{available}</Text> : null}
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

                {exceedsStock ? (
                  <Text accessibilityRole="alert" className="text-meta font-medium text-warning dark:text-warning-dark">
                    Dispatched quantity exceeds available stock.
                  </Text>
                ) : null}

                {isCrate ? (
                  <View className="gap-4">
                    <View className="flex-row items-start gap-4">
                      <View className="flex-1">
                        <FormField
                          label="Crates"
                          value={line.crateCount}
                          onChangeText={crateCount => updateLine(line.productId, { crateCount })}
                          placeholder="0"
                          keyboardType="number-pad"
                          error={lineErrors?.crateCount}
                          testID={`dispatch-crates-${line.productId}`}
                        />
                      </View>
                      <View className="flex-1">
                        <FormField
                          label="Loose pcs (opt.)"
                          value={line.loosePieces}
                          onChangeText={loosePieces => updateLine(line.productId, { loosePieces })}
                          placeholder="0"
                          keyboardType="number-pad"
                          error={lineErrors?.loosePieces}
                          testID={`dispatch-loose-${line.productId}`}
                        />
                      </View>
                    </View>
                    <View
                      className="flex-row items-center justify-between gap-4 rounded-xl border border-line bg-surface px-4 py-2 dark:border-line-dark dark:bg-surface-dark"
                      style={{ borderCurve: "continuous" }}
                    >
                      <Text className="text-meta font-medium text-muted dark:text-muted-dark">
                        Total pieces
                      </Text>
                      <Text
                        className={`text-body font-bold ${
                          resolvedQty?.dispatchedQuantity ? "text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                        }`}
                        style={tabularNums}
                      >
                        {resolvedQty?.dispatchedQuantity
                          ? formatCrateBreakdown({
                              quantity: resolvedQty.dispatchedQuantity,
                              piecesPerCrate: line.piecesPerCrate,
                              crateCount: resolvedQty.crateCount,
                              loosePieces: resolvedQty.loosePieces,
                              unit: line.unit,
                            })
                          : `1 crate = ${line.piecesPerCrate} pcs`}
                      </Text>
                    </View>
                    <FormField
                      label="Sale price per piece (₹)"
                      hint={perCrateMinor !== null ? `${formatMoney(perCrateMinor)} per crate (${line.piecesPerCrate} pcs)` : undefined}
                      value={line.saleUnitPrice}
                      onChangeText={saleUnitPrice =>
                        updateLine(line.productId, { saleUnitPrice, priceSource: "manual" })
                      }
                      placeholder="0.00"
                      keyboardType="decimal-pad"
                      error={lineErrors?.saleUnitPrice}
                      testID={`dispatch-price-${line.productId}`}
                    />
                  </View>
                ) : (
                  <View className="flex-row gap-4">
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
                        onChangeText={saleUnitPrice =>
                          updateLine(line.productId, { saleUnitPrice, priceSource: "manual" })
                        }
                        placeholder="0.00"
                        keyboardType="decimal-pad"
                        error={lineErrors?.saleUnitPrice}
                        testID={`dispatch-price-${line.productId}`}
                      />
                    </View>
                  </View>
                )}

                {isFinalizedEdit ? (
                  <View className="flex-row gap-4">
                    <View className="flex-1">
                      <FormField
                        label={`Good ret (${unitText})`}
                        value={line.returnedQuantity}
                        onChangeText={returnedQuantity => updateLine(line.productId, { returnedQuantity })}
                        placeholder="0"
                        keyboardType="decimal-pad"
                        error={lineErrors?.returnedQuantity}
                        testID={`dispatch-returned-${line.productId}`}
                      />
                    </View>
                    <View className="flex-1">
                      <FormField
                        label={`Damaged (${unitText})`}
                        value={line.damagedQuantity}
                        onChangeText={damagedQuantity => updateLine(line.productId, { damagedQuantity })}
                        placeholder="0"
                        keyboardType="decimal-pad"
                        error={lineErrors?.damagedQuantity}
                        testID={`dispatch-damaged-${line.productId}`}
                      />
                    </View>
                  </View>
                ) : null}

                <View className="flex-row items-center justify-between gap-4 border-t border-line pt-4 dark:border-line-dark">
                  <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                    {settledPreview
                      ? `Sold ${settledPreview.soldQuantity} ${unitText} · Good −${formatMoney(settledPreview.returnAmountMinor)}${settledPreview.damageReturnAmountMinor > 0 ? ` · Dmg −${formatMoney(settledPreview.damageReturnAmountMinor)}` : ""}`
                      : dispatchPreview
                        ? isCrate ? `${dispatchPreview.dispatchedQuantity} pcs × ₹${line.saleUnitPrice}` : "Gross dispatch value"
                        : "Enter quantity & price"}
                  </Text>
                  <Text className="text-body font-bold text-ink dark:text-ink-dark" style={tabularNums}>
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
              label="Good returns"
              value={settledTotals.returnTotalMinor > 0 ? `−${formatMoney(settledTotals.returnTotalMinor)}` : formatMoney(0)}
              tone={settledTotals.returnTotalMinor > 0 ? "accent" : "default"}
            />
            <SummaryRow
              label="Damaged returns"
              value={settledTotals.damageReturnTotalMinor > 0 ? `−${formatMoney(settledTotals.damageReturnTotalMinor)}` : formatMoney(0)}
              tone={settledTotals.damageReturnTotalMinor > 0 ? "warning" : "default"}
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
          <Text accessibilityRole="alert" className="px-1 text-meta font-medium text-danger dark:text-danger-dark">
            {totalsError}
          </Text>
        ) : null}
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
        {activeTotalMinor !== undefined ? (
          <View className="flex-row items-center justify-between gap-4 px-1 pb-1">
            <Text className="text-meta font-medium text-muted dark:text-muted-dark" style={tabularNums}>
              {draft.driver?.name ?? "No driver"} · {draft.lines.length}{" "}
              {draft.lines.length === 1 ? "item" : "items"}
            </Text>
            <Text className="text-heading font-bold tracking-tight text-accent dark:text-accent-dark" style={tabularNums}>
              {formatMoney(activeTotalMinor)}
            </Text>
          </View>
        ) : null}
        <View className="flex-row gap-4">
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
