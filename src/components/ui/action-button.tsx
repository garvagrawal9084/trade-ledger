import { ActivityIndicator, Pressable, Text } from "react-native";

type Props = {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
};

export function ActionButton({ label, onPress, secondary, disabled, busy, testID }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      testID={testID}
      disabled={disabled || busy}
      onPress={onPress}
      className={`min-h-14 flex-row items-center justify-center gap-2 rounded-xl px-4 py-3 active:opacity-75 ${
        secondary
          ? "border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
          : "bg-accent"
      } ${disabled && !busy ? "opacity-40" : ""}`}
      style={{ borderCurve: "continuous" }}
    >
      {busy ? <ActivityIndicator color={secondary ? undefined : "#FFFFFF"} /> : null}
      <Text className={`text-base font-semibold ${secondary ? "text-ink dark:text-ink-dark" : "text-white"}`}>
        {label}
      </Text>
    </Pressable>
  );
}
