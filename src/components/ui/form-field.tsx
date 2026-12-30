import { Text, TextInput, View, type TextInputProps } from "react-native";
import { usePalette } from "@/theme/use-palette";

type Props = TextInputProps & { label: string; error?: string; hint?: string };

export function FormField({ label, error, hint, ...inputProps }: Props) {
  const colors = usePalette();

  return (
    <View className="gap-2">
      <Text className="text-sm font-semibold text-ink dark:text-ink-dark">{label}</Text>
      <TextInput
        {...inputProps}
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={colors.muted}
        className={`min-h-14 rounded-xl border bg-panel px-4 py-3 text-lg text-ink dark:bg-panel-dark dark:text-ink-dark ${
          error ? "border-danger dark:border-danger-dark" : "border-line dark:border-line-dark"
        }`}
        style={{ borderCurve: "continuous" }}
      />
      {error ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{error}</Text> : null}
      {!error && hint ? <Text className="text-sm leading-5 text-muted dark:text-muted-dark">{hint}</Text> : null}
    </View>
  );
}
