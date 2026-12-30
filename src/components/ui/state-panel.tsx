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
        <View className="h-14 w-14 items-center justify-center rounded-full bg-accentsoft dark:bg-accentsoft-dark">
          <SymbolView
            name={kind === "error"
              ? { ios: "exclamationmark.circle", android: "error_outline", web: "error_outline" }
              : { ios: "tray", android: "inbox", web: "inbox" }}
            size={28}
            tintColor={colors.accent}
          />
        </View>
      )}
      <Text className="text-center text-lg font-semibold text-ink dark:text-ink-dark">{title}</Text>
      {message ? <Text className="text-center text-sm leading-5 text-muted dark:text-muted-dark">{message}</Text> : null}
      {actionLabel && onAction ? <ActionButton label={actionLabel} onPress={onAction} secondary /> : null}
    </View>
  );
}
