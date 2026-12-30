import type { ReactNode } from "react";
import { Text, View } from "react-native";

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" className="text-lg font-semibold text-ink dark:text-ink-dark">{title}</Text>
      <View className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark" style={{ borderCurve: "continuous" }}>
        {children}
      </View>
    </View>
  );
}
