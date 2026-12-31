import { router } from "expo-router";
import { useCallback } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { StatePanel } from "@/components/ui/state-panel";
import { BusinessDateBar } from "@/features/dashboard/business-date-bar";
import { ComparisonCard, hasDailyActivity, PaymentsReportCard, PurchasesReportCard, SalesReportCard } from "@/features/dashboard/daily-report-sections";
import { formatBusinessDate } from "@/features/purchases/business-date";
import { A4PrintActions } from "@/features/printing/a4-print-actions";
import { loadPrintSettings } from "@/features/printing/print-settings";
import { cacheStorage } from "@/services/cache-storage";
import { useLedgerStore } from "@/stores/ledger-store";
import { usePalette } from "@/theme/use-palette";
import { getDetailedReport, reportTitles, type ReportMode } from "./report-api";
import { breakdownTables, dailyRecordTables, summaryTables } from "./report-tables";
import { ReportTable } from "./report-table";
import { buildReportHtml } from "./report-print";
import { useReport } from "./use-report";

export function DailyReportScreen({ mode }: { mode: ReportMode }) {
  const date = useLedgerStore(state => state.selectedBusinessDate);
  const colors = usePalette();
  const load = useCallback((signal: AbortSignal) => getDetailedReport(mode, date, signal), [mode, date]);
  const { data, loading, error, refresh } = useReport(`${mode}:${date}`, load);
  const breakdowns = data ? [...breakdownTables(data, data.summary, mode), ...dailyRecordTables(data, mode)] : [];

  return <ScrollView className="flex-1 bg-canvas dark:bg-canvas-dark" contentInsetAdjustmentBehavior="automatic"
    contentContainerClassName="w-full max-w-2xl self-center gap-4 px-4 pb-8 pt-4 sm:px-6"
    refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={refresh} tintColor={colors.accent} />}>
    <BusinessDateBar />
    <View className="flex-row gap-2 rounded-2xl bg-panel p-2 dark:bg-panel-dark">
      {(["daily", "purchases", "sales"] as const).map(item => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: mode === item }} onPress={() => { if (mode !== item) router.replace(`/reports/${item}`); }} className={`min-h-12 flex-1 items-center justify-center rounded-xl px-2 ${mode === item ? "bg-accenttint dark:bg-accenttint-dark" : "active:bg-surface dark:active:bg-surface-dark"}`}>
        <Text className={`text-meta font-semibold ${mode === item ? "text-accent dark:text-accent-dark" : "text-muted dark:text-muted-dark"}`}>{item === "daily" ? "Combined" : item === "purchases" ? "Purchases" : "Sales"}</Text>
      </Pressable>)}
    </View>
    <ActionButton secondary compact label="Historical analytics" onPress={() => router.navigate("/analytics")} icon={{ ios: "chart.bar.fill", android: "analytics", web: "analytics" }} />
    {error ? <StatePanel kind="error" title="Unable to refresh report" message={error} actionLabel="Retry" onAction={refresh} /> : null}
    {loading && !data ? <StatePanel kind="loading" title="Loading report…" /> : null}
    {data ? <>
      {error ? <Text className="text-meta text-muted dark:text-muted-dark">Showing the last loaded report for this date.</Text> : null}
      {mode !== "sales" ? <><PurchasesReportCard report={data.summary} showLink={false} /><PaymentsReportCard report={data.summary} showLink={false} /></> : null}
      {mode !== "purchases" ? <SalesReportCard report={data.summary} showLink={false} /> : null}
      {mode === "daily" ? <ComparisonCard report={data.summary} /> : null}
      <Text className="text-meta text-muted dark:text-muted-dark">Balances reflect currently recorded payments against the selected invoices. Return rates include good and damaged returns from finalized dispatches.</Text>
      <A4PrintActions
        disabled={loading || !!error}
        fileName={`TradeLedger-${mode}-${date}.pdf`}
        orientation="landscape"
        buildHtml={() => buildReportHtml(
          reportTitles[mode],
          formatBusinessDate(date),
          loadPrintSettings(cacheStorage),
          [...summaryTables(data.summary, mode), ...breakdowns],
        )}
      />
      {!hasDailyActivity(data.summary) ? <StatePanel title="No activity recorded" message="Choose another business date to review transactions." /> : breakdowns.map(table => <ReportTable key={`${date}:${table.title}`} table={table} />)}
    </> : null}
  </ScrollView>;
}
