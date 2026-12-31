import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

type RowProps = {
  label: string;
  value: string;
  tone?: "default" | "accent" | "muted" | "warning";
};

export function SummaryRow({ label, value, tone = "default" }: RowProps) {
  const valueClass =
    tone === "accent"
      ? "font-semibold text-accent dark:text-accent-dark"
      : tone === "warning"
        ? "font-semibold text-warning dark:text-warning-dark"
        : tone === "muted"
          ? "font-medium text-muted dark:text-muted-dark"
          : "font-semibold text-ink dark:text-ink-dark";

  return (
    <View className="flex-row items-center justify-between gap-4">
      <Text className="flex-1 text-body text-muted dark:text-muted-dark">{label}</Text>
      <Text className={`text-body ${valueClass}`} style={tabularNums}>
        {value}
      </Text>
    </View>
  );
}

type CardProps = {
  title: string;
  children: ReactNode;
  totalLabel?: string;
  totalValue?: string;
  footer?: ReactNode;
};

export function SummaryCard({ title, children, totalLabel, totalValue, footer }: CardProps) {
  const colors = usePalette();

  return (
    <View
      className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
      style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
    >
      <Text
        accessibilityRole="header"
        className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
      >
        {title}
      </Text>
      <View className="gap-2">{children}</View>
      {totalLabel && totalValue ? (
        <View className="flex-row items-center justify-between gap-4 border-t border-line pt-4 dark:border-line-dark">
          <Text className="text-body font-bold text-ink dark:text-ink-dark">{totalLabel}</Text>
          <Text
            selectable
            className="text-heading font-bold tracking-tight text-accent dark:text-accent-dark"
            style={tabularNums}
          >
            {totalValue}
          </Text>
        </View>
      ) : null}
      {footer ? (
        <View className="gap-2 border-t border-line pt-4 dark:border-line-dark">{footer}</View>
      ) : null}
    </View>
  );
}
