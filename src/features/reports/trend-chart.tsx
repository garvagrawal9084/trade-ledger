import { Text, View, ScrollView } from "react-native";
import { usePalette } from "@/theme/use-palette";
import { tabularNums } from "@/theme/tokens";
import { formatMoney } from "@/utils/money";
import type { TrendDay } from "./report-api";

export function TrendChart({ days }: { days: TrendDay[] }) {
  const colors = usePalette();
  const max = Math.max(0, ...days.flatMap(day => [day.netPurchasesMinor, day.netSalesMinor, day.paymentsMinor]));
  const legend = [{ label: "Purchases", color: colors.cobalt }, { label: "Sales", color: colors.accent }, { label: "Payments", color: colors.warning }];
  return <View className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark">
    <Text accessibilityRole="header" className="text-heading font-bold text-ink dark:text-ink-dark">Daily trend</Text>
    <View className="flex-row flex-wrap gap-4">{legend.map(item => <View key={item.label} className="flex-row items-center gap-2"><View className="h-3 w-3 rounded-sm" style={{ backgroundColor: item.color }} /><Text className="text-meta text-muted dark:text-muted-dark">{item.label}</Text></View>)}</View>
    {max === 0 ? <Text className="text-meta text-muted dark:text-muted-dark">No financial activity during this period.</Text> : <>
      <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>Scale: {formatMoney(max)} · swipe to explore</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View className="flex-row gap-3 items-end">
          {days.map(day => <View key={day.businessDate} className="items-center gap-2" accessible accessibilityLabel={`${day.businessDate}: purchases ${formatMoney(day.netPurchasesMinor)}, sales ${formatMoney(day.netSalesMinor)}, payments ${formatMoney(day.paymentsMinor)}`}>
            <View className="h-32 flex-row items-end gap-1 border-b border-line dark:border-line-dark">
              {[day.netPurchasesMinor, day.netSalesMinor, day.paymentsMinor].map((value, index) => <View key={index} className="w-3 rounded-t-sm" style={{ backgroundColor: legend[index].color, height: value / max * 128 }} />)}
            </View>
            <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>{day.businessDate.slice(5)}</Text>
          </View>)}
        </View>
      </ScrollView>
    </>}
  </View>;
}
