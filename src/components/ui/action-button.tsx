import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { ActivityIndicator, Pressable, Text, type StyleProp, type ViewStyle } from "react-native";
import { usePalette } from "@/theme/use-palette";

type Props = {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  secondary?: boolean;
  destructive?: boolean;
  compact?: boolean;
  icon?: SymbolViewProps["name"];
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

export function ActionButton({ label, accessibilityLabel, onPress, secondary, destructive, compact, icon, disabled, busy, testID, style }: Props) {
  const colors = usePalette();
  const foreground = destructive ? colors.danger : secondary ? colors.ink : colors.onaccent;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      testID={testID}
      disabled={disabled || busy}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-2 rounded-xl px-4 py-3 active:opacity-75 ${
        compact ? "min-h-12" : "min-h-14"
      } ${destructive
        ? "bg-dangersoft dark:bg-dangersoft-dark"
        : secondary
          ? "border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
          : "bg-accent dark:bg-accent-dark"
      } ${disabled && !busy ? "opacity-40" : ""}`}
      style={[{ borderCurve: "continuous" }, style]}
    >
      {busy ? <ActivityIndicator color={foreground} /> : icon ? <SymbolView name={icon} size={19} tintColor={foreground} /> : null}
      <Text className={`flex-shrink text-center font-semibold ${compact ? "text-sm" : "text-base"}`} style={{ color: foreground }}>
        {label}
      </Text>
    </Pressable>
  );
}
