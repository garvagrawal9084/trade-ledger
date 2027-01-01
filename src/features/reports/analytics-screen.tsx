import { router } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { StatePanel } from "@/components/ui/state-panel";
import { SummaryCard, SummaryRow } from "@/components/ui/summary-card";
import { FormField } from "@/components/ui/form-field";
import { BusinessDateField } from "@/features/purchases/business-date-field";
import { currentBusinessDate, formatBusinessDate, isBusinessDate, shiftBusinessDate } from "@/features/purchases/business-date";
import { useLedgerStore } from "@/stores/ledger-store";
import { formatSignedMoney } from "@/utils/money";
import { usePalette } from "@/theme/use-palette";
import { getAnalytics } from "./report-api";
import { amount, breakdownTables, trendTable } from "./report-tables";
import { ReportTable } from "./report-table";
import { TrendChart } from "./trend-chart";
import { useReport } from "./use-report";

type Range = { startDate: string; endDate: string };
export function AnalyticsScreen() {
  const selectedDate = useLedgerStore(state => state.selectedBusinessDate);
  const [range, setRange] = useState<Range>(() => ({ startDate: shiftBusinessDate(selectedDate, -6), endDate: selectedDate }));
  const [draft, setDraft] = useState(range);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [productFilter, setProductFilter] = useState("");
  const [driverFilter, setDriverFilter] = useState("");
  const colors = usePalette();
  const load = useCallback((signal: AbortSignal) => getAnalytics(range.startDate, range.endDate, signal), [range.startDate, range.endDate]);
  const { data, loading, error, refresh } = useReport(`${range.startDate}:${range.endDate}`, load);

  function apply(next: Range) {
    const spanMs = Date.parse(`${next.endDate}T00:00:00Z`) - Date.parse(`${next.startDate}T00:00:00Z`);
    if (!isBusinessDate(next.startDate) || !isBusinessDate(next.endDate) || spanMs < 0 || spanMs > 365 * 86_400_000) {
      setRangeError("Choose valid dates in chronological order, up to 366 days."); return;
    }
    setRangeError(null); setDraft(next); setRange(next);
  }
  function preset(days: number, yesterday = false) {
    const today = currentBusinessDate();
    const endDate = yesterday ? shiftBusinessDate(today, -1) : today;
    apply({ startDate: shiftBusinessDate(endDate, 1 - days), endDate });
  }

  return <ScrollView className="flex-1 bg-canvas dark:bg-canvas-dark" contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
    contentContainerClassName="w-full max-w-2xl self-center gap-4 px-4 pb-8 pt-4 sm:px-6"
    refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={refresh} tintColor={colors.accent} />}>
    <ActionButton label="Daily reports" secondary onPress={() => router.push("/reports/daily")} icon={{ ios: "doc.text.fill", android: "receipt_long", web: "receipt_long" }} />
    <View className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark">
      <Text accessibilityRole="header" className="text-heading font-bold text-ink dark:text-ink-dark">Date range</Text>
      <View className="flex-row flex-wrap gap-2"><ActionButton label="Today" secondary compact onPress={() => preset(1)} /><ActionButton label="Yesterday" secondary compact onPress={() => preset(1, true)} /><ActionButton label="Week" secondary compact onPress={() => preset(7)} /><ActionButton label="Month" secondary compact onPress={() => { const today = currentBusinessDate(); apply({ startDate: `${today.slice(0, 7)}-01`, endDate: today }); }} /></View>
      <BusinessDateField label="From" value={draft.startDate} onChange={startDate => setDraft(previous => ({ ...previous, startDate }))} testID="analytics-start" />
      <BusinessDateField label="To" value={draft.endDate} onChange={endDate => setDraft(previous => ({ ...previous, endDate }))} testID="analytics-end" />
      {rangeError ? <Text accessibilityRole="alert" className="text-meta text-danger dark:text-danger-dark">{rangeError}</Text> : null}
      <ActionButton label="Apply date range" onPress={() => apply(draft)} />
    </View>
    <Text className="text-meta font-semibold text-muted dark:text-muted-dark">{formatBusinessDate(range.startDate)} – {formatBusinessDate(range.endDate)}</Text>
    {error ? <StatePanel kind="error" title="Unable to load analytics" message={error} actionLabel="Retry" onAction={refresh} /> : null}
    {loading && !data ? <StatePanel kind="loading" title="Loading analytics…" /> : null}
    {data ? <>
      {error ? <Text className="text-meta text-muted dark:text-muted-dark">Showing the last loaded analytics for this range.</Text> : null}
      <SummaryCard title="Period totals" totalLabel="Finalized net sales" totalValue={amount(data.summary.sales.finalizedNetSalesTotalMinor)}>
        <SummaryRow label="Net purchases" value={amount(data.summary.purchases.netTotalMinor)} />
        <SummaryRow label="Payments recorded" value={amount(data.summary.payments.totalPaidMinor)} />
        <SummaryRow label="Current outstanding on bills" value={amount(data.summary.purchases.outstandingAgainstDateMinor)} tone="warning" />
        <SummaryRow label="Pending dispatch value" value={amount(data.summary.sales.pendingDispatchTotalMinor)} tone="warning" />
        <SummaryRow label="Company LESS" value={amount(data.summary.purchases.discountTotalMinor)} />
        {data.summary.purchases.tradeDiscountTotalMinor > 0 ? (
          <SummaryRow label="Trade discounts" value={`−${amount(data.summary.purchases.tradeDiscountTotalMinor)}`} />
        ) : null}
        {data.summary.purchases.roundOffTotalMinor !== 0 ? (
          <SummaryRow label="Round off (R/O)" value={formatSignedMoney(data.summary.purchases.roundOffTotalMinor)} />
        ) : null}
        <SummaryRow label="Damage credits earned" value={amount(data.summary.purchases.damageCreditEarnedMinor)} />
      </SummaryCard>
      <TrendChart days={data.daily} />
      <Text className="text-meta text-muted dark:text-muted-dark">Tap a date to view its saved records. Outstanding balances reflect current recorded payments against bills in the period. Return rates include good and damaged returns from finalized dispatches, grouped by unit.</Text>
      <ReportTable key={`${range.startDate}:${range.endDate}:daily`} table={trendTable(data.daily)} />
      <View className="gap-3 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark">
        <Text className="text-heading font-bold text-ink dark:text-ink-dark">Breakdown filters</Text>
        <FormField label="Find product" value={productFilter} onChangeText={setProductFilter} placeholder="Product name" />
        <FormField label="Find driver" value={driverFilter} onChangeText={setDriverFilter} placeholder="Driver name" />
      </View>
      {breakdownTables(data, data.summary, "daily", productFilter, driverFilter).map(table => <ReportTable key={`${range.startDate}:${range.endDate}:${table.title}`} table={table} />)}
    </> : null}
  </ScrollView>;
}
