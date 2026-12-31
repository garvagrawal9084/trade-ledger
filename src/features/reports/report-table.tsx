import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { tabularNums } from "@/theme/tokens";
import { useLedgerStore } from "@/stores/ledger-store";
import type { TableData, TableRow } from "./report-tables";

const columnWidth = (index: number) => index === 0 ? 168 : 128;
const rowStyle = "min-h-12 flex-row items-center border-b border-line dark:border-line-dark";

export function ReportTable({ table }: { table: TableData }) {
  const [visible, setVisible] = useState(12);
  const chooseDate = useLedgerStore(state => state.setBusinessDate);

  function open(row: TableRow) {
    if (row.href) router.push(row.href);
    if (row.date) {
      chooseDate(row.date);
      router.push("/reports/daily");
    }
  }

  return (
    <View className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark" style={{ borderCurve: "continuous" }}>
      <Text accessibilityRole="header" className="text-heading font-bold text-ink dark:text-ink-dark">{table.title}</Text>
      {table.rows.length === 0 ? (
        <Text className="text-meta text-muted dark:text-muted-dark">No matching records.</Text>
      ) : (
        <>
          {table.columns.length > 2 ? (
            <Text className="text-meta text-muted dark:text-muted-dark">Swipe sideways for all columns.</Text>
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled>
            <View>
              <View className="flex-row border-b border-line bg-surface dark:border-line-dark dark:bg-surface-dark">
                {table.columns.map((column, index) => (
                  <Text key={column} style={{ width: columnWidth(index) }} className="p-2 text-meta font-semibold text-muted dark:text-muted-dark">
                    {column}
                  </Text>
                ))}
              </View>
              {table.rows.slice(0, visible).map((row, index) => {
                const linked = Boolean(row.href || row.date);
                const cells = row.cells.map((cell, cellIndex) => (
                  <Text key={cellIndex} selectable={!linked} style={[tabularNums, { width: columnWidth(cellIndex) }]}
                    className={`p-2 text-meta ${cellIndex === 0 && linked ? "font-bold text-accent dark:text-accent-dark" : "text-ink dark:text-ink-dark"}`}>
                    {cell}
                  </Text>
                ));
                return linked ? (
                  <Pressable key={index} onPress={() => open(row)} accessibilityRole="link"
                    className={`${rowStyle} active:bg-surface dark:active:bg-surface-dark`}>
                    {cells}
                  </Pressable>
                ) : <View key={index} className={rowStyle}>{cells}</View>;
              })}
            </View>
          </ScrollView>
          {table.rows.length > visible ? (
            <ActionButton secondary compact label={`Show more (${table.rows.length - visible} remaining)`} onPress={() => setVisible(count => count + 24)} />
          ) : null}
        </>
      )}
    </View>
  );
}
