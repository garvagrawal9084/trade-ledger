import { ActivityIndicator, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { ActionButton } from "./action-button";
import { usePalette } from "@/theme/use-palette";

type Props = {
  title: string;
  message?: string;
  kind?: "loading" | "error" | "empty";
  actionLabel?: string;
  onAction?: () => void;
};

export function StatePanel({ title, message, kind = "empty", actionLabel, onAction }: Props) {
  const colors = usePalette();

  return (
    <View className="items-center gap-3 px-5 py-12" accessibilityRole={kind === "error" ? "alert" : undefined}>
      {kind === "loading" ? <ActivityIndicator size="large" color={colors.accent} /> : (
        <View className={`h-16 w-16 items-center justify-center rounded-2xl ${kind === "error" ? "bg-dangersoft dark:bg-dangersoft-dark" : "bg-accentsoft dark:bg-accentsoft-dark"}`} style={{ borderCurve: "continuous" }}>
          <SymbolView
            name={kind === "error"
              ? { ios: "exclamationmark.circle", android: "error_outline", web: "error_outline" }
              : { ios: "tray", android: "inbox", web: "inbox" }}
            size={28}
            tintColor={kind === "error" ? colors.danger : colors.accent}
          />
        </View>
      )}
      <Text className="text-center text-xl font-semibold text-ink dark:text-ink-dark">{title}</Text>
      {message ? <Text className="text-center text-sm leading-5 text-muted dark:text-muted-dark">{message}</Text> : null}
      {actionLabel && onAction ? <ActionButton label={actionLabel} onPress={onAction} secondary /> : null}
    </View>
  );
}
