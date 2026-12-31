import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useSyncExternalStore } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { StatePanel } from "@/components/ui/state-panel";
import { currentBusinessDate, formatBusinessDate } from "@/features/purchases/business-date";
import { gradients, tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";
import { BusinessDateBar } from "./business-date-bar";
import {
  DriverSummarySection,
  hasDailyActivity,
  PaymentsReportCard,
  PurchasesReportCard,
  ReportMetaNotices,
  SalesReportCard,
} from "./daily-report-sections";
import { useDailyReport } from "./use-daily-report";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

type QuickShortcut = {
  label: string;
  href: "/sales/dispatches/new" | "/sales/dispatches" | "/reports/daily";
  icon: { ios: "truck.box.fill" | "arrow.uturn.backward.circle.fill" | "chart.bar.fill"; android: "local_shipping" | "assignment_return" | "analytics"; web: "local_shipping" | "assignment_return" | "analytics" };
  testID: string;
};

const shortcuts: QuickShortcut[] = [
  {
    label: "New dispatch",
    href: "/sales/dispatches/new",
    icon: { ios: "truck.box.fill", android: "local_shipping", web: "local_shipping" },
    testID: "quick-new-dispatch",
  },
  {
    label: "Returns",
    href: "/sales/dispatches",
    icon: { ios: "arrow.uturn.backward.circle.fill", android: "assignment_return", web: "assignment_return" },
    testID: "quick-record-returns",
  },
  {
    label: "Daily report",
    href: "/reports/daily",
    icon: { ios: "chart.bar.fill", android: "analytics", web: "analytics" },
    testID: "quick-daily-report",
  },
];

export function DailyDashboardScreen() {
  const colors = usePalette();
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const { selectedDate, data, report, initialLoading, refreshing, error, refresh } = useDailyReport();

  const today = hydrated ? currentBusinessDate() : null;
  const isToday = today !== null && selectedDate === today;
  const dateLabel = hydrated ? formatBusinessDate(selectedDate) : "Selected day";

  const heroSubtitle = !report
    ? initialLoading
      ? "Loading daily totals…"
      : "Unable to load totals for this date"
    : report.sales.finalizedCount === 0 && report.sales.pendingCount === 0
      ? "No driver dispatches recorded for this date"
      : [
          `${report.sales.finalizedCount} finalized`,
          report.sales.pendingCount > 0 ? `${report.sales.pendingCount} pending returns` : null,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <AmbientBackdrop />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.accent}
          />
        }
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-8 pt-4 sm:px-6"
      >
        <BusinessDateBar />

        {/* Dominant focal hero — confirmed net sales with key daily splits */}
        <View
          className="overflow-hidden rounded-3xl p-6"
          style={{
            borderCurve: "continuous",
            backgroundColor: gradients.emerald.fallback,
            backgroundImage: gradients.emerald.css,
            boxShadow: gradients.emerald.glow,
          }}
        >
          <View
            pointerEvents="none"
            className="absolute inset-0"
            style={{ backgroundImage: gradients.emerald.orb }}
          />
          <View className="gap-6">
            <View className="flex-row items-center justify-between gap-4">
              <Text
                className="text-meta font-semibold uppercase tracking-widest"
                style={{ color: "rgba(255, 255, 255, 0.82)" }}
              >
                {isToday ? "Today · Finalized net sales" : `${dateLabel} · Net sales`}
              </Text>
              <View
                className="h-10 w-10 items-center justify-center rounded-xl"
                style={{
                  borderCurve: "continuous",
                  backgroundColor: colors.glass.heroChipFill,
                  borderColor: colors.glass.heroChipBorder,
                  borderWidth: 1,
                }}
              >
                <SymbolView
                  name={{ ios: "indianrupeesign.circle.fill", android: "currency_rupee", web: "currency_rupee" }}
                  size={18}
                  tintColor={colors.heroink}
                />
              </View>
            </View>

            <View className="gap-1">
              <Text
                selectable
                className="text-metric font-bold tracking-tight text-heroink"
                style={tabularNums}
                testID="dashboard-net-sales"
              >
                {report ? formatMoney(report.sales.finalizedNetSalesTotalMinor) : "—"}
              </Text>
              <Text className="text-meta font-medium" style={{ color: "rgba(255, 255, 255, 0.86)" }}>
                {heroSubtitle}
              </Text>
            </View>

            <View
              className="flex-row flex-wrap items-center gap-x-6 gap-y-4 border-t pt-4"
              style={{ borderTopColor: "rgba(255, 255, 255, 0.22)" }}
            >
              <View className="gap-1">
                <Text className="text-meta font-medium" style={{ color: "rgba(255, 255, 255, 0.78)" }}>
                  Pending dispatch
                </Text>
                <Text selectable className="text-body font-bold text-heroink" style={tabularNums}>
                  {report ? formatMoney(report.sales.pendingDispatchTotalMinor) : "—"}
                </Text>
              </View>
              <View className="gap-1">
                <Text className="text-meta font-medium" style={{ color: "rgba(255, 255, 255, 0.78)" }}>
                  Net purchases
                </Text>
                <Text selectable className="text-body font-bold text-heroink" style={tabularNums}>
                  {report ? formatMoney(report.purchases.netTotalMinor) : "—"}
                </Text>
              </View>
              <View className="gap-1">
                <Text className="text-meta font-medium" style={{ color: "rgba(255, 255, 255, 0.78)" }}>
                  Payments
                </Text>
                <Text selectable className="text-body font-bold text-heroink" style={tabularNums}>
                  {report ? formatMoney(report.payments.totalPaidMinor) : "—"}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Quick actions */}
        <View className="gap-2">
          <View className="flex-row gap-4">
            <ActionButton
              label="New purchase"
              accessibilityLabel="New purchase invoice"
              icon={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }}
              onPress={() => router.push("/purchases/new")}
              testID="new-purchase-invoice"
              style={{ flex: 1 }}
            />
            <ActionButton
              label="Pay"
              accessibilityLabel="Record payment"
              warm
              icon={{ ios: "banknote.fill", android: "payments", web: "payments" }}
              onPress={() => router.push("/purchases/payments/new")}
              testID="quick-record-payment"
            />
          </View>

          <View className="flex-row gap-2">
            {shortcuts.map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                testID={item.testID}
                onPress={() => router.push(item.href)}
                className="min-h-11 flex-1 flex-row items-center justify-center gap-1 rounded-2xl border border-line bg-panel px-2 py-2 active:bg-surface dark:border-line-dark dark:bg-panel-dark dark:active:bg-surface-dark"
                style={{ borderCurve: "continuous", boxShadow: colors.shadows.secondaryButton }}
              >
                <SymbolView name={item.icon} size={15} tintColor={colors.accent} />
                <Text
                  className="flex-shrink text-meta font-semibold text-ink dark:text-ink-dark"
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Stale-data refresh error banner */}
        {report && error ? (
          <View
            className="gap-4 rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text accessibilityRole="alert" className="text-meta text-danger dark:text-danger-dark">
              Showing last loaded summary. {error}
            </Text>
            <ActionButton label="Try again" secondary compact onPress={refresh} />
          </View>
        ) : null}

        {initialLoading ? (
          <StatePanel kind="loading" title={`Loading ${dateLabel}…`} />
        ) : !report && error ? (
          <StatePanel
            kind="error"
            title="Unable to load daily summary"
            message={error}
            actionLabel="Try again"
            onAction={refresh}
          />
        ) : report && data ? (
          <>
            <ReportMetaNotices result={data} />
            {!hasDailyActivity(report) ? (
              <StatePanel
                title="No activity recorded"
                message={`No purchases, payments, or driver dispatches are recorded for ${dateLabel}.`}
                icon={{ ios: "calendar", android: "calendar_today", web: "calendar_today" }}
                tone="cobalt"
                actionLabel="New purchase invoice"
                onAction={() => router.push("/purchases/new")}
              />
            ) : (
              <View className="gap-6">
                <PurchasesReportCard report={report} missingBreakdown={data.missingPurchaseBreakdown} />
                <SalesReportCard report={report} />
                <PaymentsReportCard report={report} />
                <DriverSummarySection report={report} />
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
