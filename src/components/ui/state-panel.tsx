import { type SymbolViewProps } from "expo-symbols";
import { ActivityIndicator, Text, View } from "react-native";
import type { GradientPreset } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { ActionButton } from "./action-button";
import { IconTile } from "./icon-tile";

type Props = {
  title: string;
  message?: string;
  kind?: "loading" | "error" | "empty";
  icon?: SymbolViewProps["name"];
  tone?: GradientPreset;
  actionLabel?: string;
  onAction?: () => void;
};

export function StatePanel({ title, message, kind = "empty", icon, tone = "emerald", actionLabel, onAction }: Props) {
  const colors = usePalette();
  const isError = kind === "error";

  const resolvedIcon: SymbolViewProps["name"] = icon ?? (isError
    ? { ios: "exclamationmark.circle", android: "error_outline", web: "error_outline" }
    : { ios: "tray", android: "inbox", web: "inbox" });

  return (
    <View
      className="items-center gap-4 px-6 py-12"
      accessibilityRole={isError ? "alert" : undefined}
    >
      {kind === "loading" ? (
        <View
          className="h-16 w-16 items-center justify-center rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
          style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
        >
          <ActivityIndicator size="small" color={colors.accent} />
        </View>
      ) : (
        <View
          className={`h-20 w-20 items-center justify-center rounded-3xl ${
            isError ? "bg-dangersoft dark:bg-dangersoft-dark" : "bg-surface dark:bg-surface-dark"
          }`}
          style={{ borderCurve: "continuous" }}
        >
          <IconTile icon={resolvedIcon} tone={isError ? "rose" : tone} size="lg" />
        </View>
      )}
      <View className="max-w-xs items-center gap-1.5">
        <Text className="text-center text-lg font-bold tracking-tight text-ink dark:text-ink-dark">
          {title}
        </Text>
        {message ? (
          <Text className="text-center text-sm leading-5 text-muted dark:text-muted-dark">
            {message}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <View className="pt-1">
          <ActionButton label={actionLabel} onPress={onAction} subtle compact />
        </View>
      ) : null}
    </View>
  );
}
