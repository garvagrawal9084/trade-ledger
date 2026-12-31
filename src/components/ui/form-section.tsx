import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { usePalette } from "@/theme/use-palette";

type Props = {
  title: string;
  description?: string;
  right?: ReactNode;
  children: ReactNode;
};

export function FormSection({ title, description, right, children }: Props) {
  const colors = usePalette();

  return (
    <View className="gap-3">
      <View className="flex-row items-end justify-between gap-3 px-1">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text
            accessibilityRole="header"
            className="text-xs font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
          >
            {title}
          </Text>
          {description ? (
            <Text className="text-xs leading-4 text-muted dark:text-muted-dark">{description}</Text>
          ) : null}
        </View>
        {right}
      </View>
      <View
        className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
        style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
      >
        {children}
      </View>
    </View>
  );
}
