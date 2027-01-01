import { Link } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, Text, View } from "react-native";
import { IconTile } from "@/components/ui/icon-tile";
import { StatusBadge } from "@/components/ui/status-badge";
import { SummaryCard, SummaryRow } from "@/components/ui/summary-card";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney, formatSignedMoney } from "@/utils/money";
import {
  formatSignedMoneyDelta,
  formatUnitLabel,
  type DailyReport,
  type DailyReportResult,
} from "./daily-report";

export function hasDailyActivity(report: DailyReport): boolean {
  return (
    report.purchases.invoiceCount > 0 ||
    report.purchases.draftCount > 0 ||
    report.purchases.cancelledCount > 0 ||
    report.payments.receiptCount > 0 ||
    report.payments.cancelledCount > 0 ||
    report.sales.finalizedCount > 0 ||
    report.sales.pendingCount > 0 ||
    report.sales.cancelledCount > 0
  );
}

export function ReportMetaNotices({ result }: { result: DailyReportResult }) {
  if (!result.truncated && !result.missingPurchaseBreakdown && result.source === "server") {
    return null;
  }

  return (
    <View className="gap-2">
      {result.truncated ? (
        <View
          className="rounded-2xl border border-warningborder bg-warningtint p-4 dark:border-warningborder-dark dark:bg-warningtint-dark"
          style={{ borderCurve: "continuous" }}
        >
          <Text accessibilityRole="alert" className="text-meta font-medium text-warning dark:text-warning-dark">
            Showing partial totals because older records exceed the fallback scan limit. Deploy the updated backend for complete historical aggregation.
          </Text>
        </View>
      ) : null}
      {result.missingPurchaseBreakdown ? (
        <View
          className="rounded-2xl border border-warningborder bg-warningtint p-4 dark:border-warningborder-dark dark:bg-warningtint-dark"
          style={{ borderCurve: "continuous" }}
        >
          <Text className="text-meta font-medium text-warning dark:text-warning-dark">
            One or more purchase invoices omit gross or discount snapshots on the current server response.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function SectionFooterLink({ label, href }: { label: string; href: "/purchases/history" | "/purchases/payments" | "/sales/dispatches" }) {
  const colors = usePalette();

  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="link"
        className="min-h-11 flex-row items-center justify-between gap-2 active:opacity-70"
      >
        <Text className="text-meta font-bold text-accent dark:text-accent-dark">{label}</Text>
        <SymbolView
          name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
          size={14}
          tintColor={colors.accent}
        />
      </Pressable>
    </Link>
  );
}

export function PurchasesReportCard({
  report,
  missingBreakdown,
  showLink = true,
}: {
  report: DailyReport;
  missingBreakdown?: boolean;
  showLink?: boolean;
}) {
  const { purchases } = report;
  const hasInvoices = purchases.invoiceCount > 0;
  const excludedParts: string[] = [];
  if (purchases.draftCount > 0) {
    excludedParts.push(`${purchases.draftCount} draft`);
  }
  if (purchases.cancelledCount > 0) {
    excludedParts.push(`${purchases.cancelledCount} cancelled`);
  }

  return (
    <SummaryCard
      title={`Purchases · ${purchases.invoiceCount} ${purchases.invoiceCount === 1 ? "invoice" : "invoices"}`}
      totalLabel="Net purchases"
      totalValue={hasInvoices ? formatMoney(purchases.netTotalMinor) : formatMoney(0)}
      footer={
        showLink || excludedParts.length > 0 || purchases.damageCreditEarnedMinor > 0 ? (
          <View className="gap-2">
            {purchases.damageCreditEarnedMinor > 0 ? (
              <Text className="text-meta text-muted dark:text-muted-dark">
                Damage credits are carried forward to future supplier bills and are not deducted from net purchases.
              </Text>
            ) : null}
            {excludedParts.length > 0 ? (
              <Text className="text-meta text-muted dark:text-muted-dark">
                Excluded from totals: {excludedParts.join(" · ")}.
              </Text>
            ) : null}
            {showLink ? <SectionFooterLink label="View purchase history" href="/purchases/history" /> : null}
          </View>
        ) : undefined
      }
    >
      <SummaryRow
        label="Gross purchases"
        value={missingBreakdown ? "Unavailable" : formatMoney(purchases.grossTotalMinor)}
      />
      <SummaryRow
        label="Company discounts (LESS)"
        value={missingBreakdown ? "Unavailable" : formatMoney(purchases.discountTotalMinor)}
        tone={purchases.discountTotalMinor > 0 ? "muted" : "default"}
      />
      {purchases.tradeDiscountTotalMinor > 0 ? (
        <SummaryRow
          label="Trade discounts"
          value={`−${formatMoney(purchases.tradeDiscountTotalMinor)}`}
          tone="muted"
        />
      ) : null}
      {purchases.roundOffTotalMinor !== 0 ? (
        <SummaryRow
          label="Round off (R/O)"
          value={formatSignedMoney(purchases.roundOffTotalMinor)}
          tone="muted"
        />
      ) : null}
      {purchases.damageDeductionTotalMinor > 0 ? (
        <SummaryRow
          label="Damage deductions"
          value={formatMoney(purchases.damageDeductionTotalMinor)}
          tone="muted"
        />
      ) : null}
      <SummaryRow
        label="Damage credits earned"
        value={formatMoney(purchases.damageCreditEarnedMinor)}
        tone={purchases.damageCreditEarnedMinor > 0 ? "warning" : "muted"}
      />
      <SummaryRow
        label="Prior credit applied"
        value={formatMoney(purchases.priorCreditAppliedMinor)}
        tone={purchases.priorCreditAppliedMinor > 0 ? "accent" : "muted"}
      />
      {hasInvoices ? (
        <View className="mt-2 gap-2 border-t border-line pt-2 dark:border-line-dark">
          <SummaryRow label="Net payable (after credit)" value={formatMoney(purchases.payableTotalMinor)} />
          <SummaryRow
            label="Paid against these bills"
            value={formatMoney(purchases.paidAgainstDateMinor)}
            tone={purchases.paidAgainstDateMinor > 0 ? "accent" : "muted"}
          />
          <SummaryRow
            label="Outstanding on these bills"
            value={formatMoney(purchases.outstandingAgainstDateMinor)}
            tone={purchases.outstandingAgainstDateMinor > 0 ? "warning" : "accent"}
          />
        </View>
      ) : null}
    </SummaryCard>
  );
}

export function PaymentsReportCard({
  report,
  showLink = true,
}: {
  report: DailyReport;
  showLink?: boolean;
}) {
  const { payments } = report;

  return (
    <SummaryCard
      title={`Payments recorded · ${payments.receiptCount} ${payments.receiptCount === 1 ? "receipt" : "receipts"}`}
      totalLabel="Total paid on this date"
      totalValue={formatMoney(payments.totalPaidMinor)}
      footer={
        <View className="gap-2">
          <Text className="text-meta text-muted dark:text-muted-dark">
            Counted by payment date only. Separate from purchase totals — never counted as a second purchase.
          </Text>
          {payments.cancelledCount > 0 ? (
            <Text className="text-meta text-muted dark:text-muted-dark">
              Excluded: {payments.cancelledCount} cancelled {payments.cancelledCount === 1 ? "receipt" : "receipts"}.
            </Text>
          ) : null}
          {showLink ? <SectionFooterLink label="View payments & receipts" href="/purchases/payments" /> : null}
        </View>
      }
    >
      <SummaryRow label="Recorded receipts" value={String(payments.receiptCount)} />
    </SummaryCard>
  );
}

export function SalesReportCard({
  report,
  showLink = true,
}: {
  report: DailyReport;
  showLink?: boolean;
}) {
  const { sales } = report;

  return (
    <SummaryCard
      title={`Sales & dispatches · ${sales.finalizedCount} finalized`}
      totalLabel="Finalized net sales"
      totalValue={formatMoney(sales.finalizedNetSalesTotalMinor)}
      footer={
        <View className="gap-4">
          {/* Pending dispatch value kept strictly separate from finalized sales */}
          <View
            className="gap-2 rounded-2xl border border-warningborder bg-warningtint p-4 dark:border-warningborder-dark dark:bg-warningtint-dark"
            style={{ borderCurve: "continuous" }}
          >
            <View className="flex-row items-center justify-between gap-4">
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-meta font-semibold uppercase tracking-widest text-warning dark:text-warning-dark">
                  Pending dispatch value
                </Text>
                <Text className="text-meta text-muted dark:text-muted-dark">
                  {sales.pendingCount === 0
                    ? "All dispatches settled"
                    : `${sales.pendingCount} ${sales.pendingCount === 1 ? "dispatch" : "dispatches"} awaiting returns`}
                </Text>
              </View>
              <Text
                selectable
                className="text-heading font-bold tracking-tight text-warning dark:text-warning-dark"
                style={tabularNums}
              >
                {formatMoney(sales.pendingDispatchTotalMinor)}
              </Text>
            </View>
            {sales.pendingQuantitiesByUnit.length > 0 ? (
              <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                Out:{" "}
                {sales.pendingQuantitiesByUnit
                  .map((entry) => `${entry.dispatched} ${formatUnitLabel(entry.unit)}`)
                  .join(" · ")}
              </Text>
            ) : null}
          </View>

          {sales.finalizedQuantitiesByUnit.length > 0 ? (
            <View className="gap-2">
              <Text className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark">
                Finalized quantities by unit
              </Text>
              {sales.finalizedQuantitiesByUnit.map((entry) => (
                <View key={entry.unit} className="flex-row items-center justify-between gap-2">
                  <Text className="text-meta font-semibold text-ink dark:text-ink-dark">
                    {formatUnitLabel(entry.unit)}
                  </Text>
                  <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                    {entry.dispatched} out · {entry.returned} good · {entry.damaged} damaged · {entry.sold} sold
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {sales.cancelledCount > 0 ? (
            <Text className="text-meta text-muted dark:text-muted-dark">
              Excluded: {sales.cancelledCount} cancelled {sales.cancelledCount === 1 ? "dispatch" : "dispatches"}.
            </Text>
          ) : null}

          {showLink ? <SectionFooterLink label="View driver dispatches" href="/sales/dispatches" /> : null}
        </View>
      }
    >
      <SummaryRow label="Finalized gross dispatch" value={formatMoney(sales.finalizedGrossTotalMinor)} />
      <SummaryRow
        label="Good returns"
        value={formatMoney(sales.finalizedReturnTotalMinor)}
        tone={sales.finalizedReturnTotalMinor > 0 ? "muted" : "default"}
      />
      <SummaryRow label="Damaged returns" value={formatMoney(sales.finalizedDamageReturnTotalMinor)} />
    </SummaryCard>
  );
}

export function DriverSummarySection({ report }: { report: DailyReport }) {
  const colors = usePalette();

  return (
    <View className="gap-2">
      <Text
        accessibilityRole="header"
        className="px-1 text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
      >
        Driver-wise summary
      </Text>

      {report.drivers.length === 0 ? (
        <View
          className="gap-1 rounded-3xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
          style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
        >
          <Text className="text-body font-bold text-ink dark:text-ink-dark">
            No active driver dispatches
          </Text>
          <Text className="text-meta text-muted dark:text-muted-dark">
            Dispatches and settled returns for this date will be grouped here by driver.
          </Text>
        </View>
      ) : (
        <View
          className="overflow-hidden rounded-3xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
          style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
        >
          {report.drivers.map((driver, index) => {
            const isLast = index === report.drivers.length - 1;
            const tripLabel = [
              driver.finalizedCount > 0 ? `${driver.finalizedCount} finalized` : null,
              driver.pendingCount > 0 ? `${driver.pendingCount} pending` : null,
            ]
              .filter(Boolean)
              .join(" · ");

            return (
              <Link key={driver.driverId} href="/sales/dispatches" asChild>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`${driver.driverName}: ${formatMoney(driver.finalizedNetSalesTotalMinor)} finalized net sales`}
                  className={`gap-2 p-4 active:bg-surface dark:active:bg-surface-dark ${
                    isLast ? "" : "border-b border-line dark:border-line-dark"
                  }`}
                >
                  <View className="flex-row items-center gap-4">
                    <IconTile
                      icon={{ ios: "person.fill", android: "badge", web: "badge" }}
                      tone={driver.pendingCount > 0 ? "amber" : "sky"}
                      size="sm"
                    />
                    <View className="min-w-0 flex-1 gap-1">
                      <Text className="text-body font-bold text-ink dark:text-ink-dark" numberOfLines={1}>
                        {driver.driverName}
                      </Text>
                      <Text className="text-meta text-muted dark:text-muted-dark" numberOfLines={1} style={tabularNums}>
                        {tripLabel}
                      </Text>
                    </View>
                    <View className="items-end gap-1">
                      <Text
                        selectable
                        className="text-body font-bold tracking-tight text-ink dark:text-ink-dark"
                        style={tabularNums}
                      >
                        {formatMoney(driver.finalizedNetSalesTotalMinor)}
                      </Text>
                      <Text className="text-meta text-muted dark:text-muted-dark">
                        Net sales
                      </Text>
                    </View>
                  </View>

                  <View className="flex-row flex-wrap items-center justify-between gap-2 pl-14">
                    <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
                      Gross {formatMoney(driver.finalizedGrossTotalMinor)} · Returns{" "}
                      {formatMoney(driver.finalizedReturnTotalMinor)} · Damaged {formatMoney(driver.finalizedDamageReturnTotalMinor)}
                    </Text>
                    {driver.pendingDispatchTotalMinor > 0 ? (
                      <StatusBadge
                        label={`Pending ${formatMoney(driver.pendingDispatchTotalMinor)}`}
                        tone="warning"
                        dot
                        tabular
                      />
                    ) : null}
                  </View>
                </Pressable>
              </Link>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function ComparisonCard({ report }: { report: DailyReport }) {
  const diff = report.salesMinusPurchasesMinor;

  return (
    <SummaryCard
      title="Daily comparison"
      totalLabel="Sales minus purchases (not profit)"
      totalValue={formatSignedMoneyDelta(diff, formatMoney)}
      footer={
        <Text className="text-meta text-muted dark:text-muted-dark">
          Simple difference between finalized net sales and net purchases for this date. This is not profit — profit requires cost of goods sold, inventory valuation, and expenses.
        </Text>
      }
    >
      <SummaryRow label="Finalized net sales" value={formatMoney(report.sales.finalizedNetSalesTotalMinor)} />
      <SummaryRow label="Net purchases" value={formatMoney(report.purchases.netTotalMinor)} />
    </SummaryCard>
  );
}
