import { useState } from "react";
import { Text, TextInput, View, type TextInputProps } from "react-native";
import { usePalette } from "@/theme/use-palette";

type Props = TextInputProps & { label: string; error?: string; hint?: string };

export function FormField({ label, error, hint, onFocus, onBlur, style, ...inputProps }: Props) {
  const colors = usePalette();
  const [focused, setFocused] = useState(false);

  return (
    <View className="gap-2">
      <Text className="text-sm font-semibold text-ink dark:text-ink-dark">{label}</Text>
      <TextInput
        {...inputProps}
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={colors.muted}
        selectionColor={colors.accent}
        onFocus={event => { setFocused(true); onFocus?.(event); }}
        onBlur={event => { setFocused(false); onBlur?.(event); }}
        className="min-h-14 rounded-xl border bg-canvas px-4 py-3 text-base text-ink dark:bg-canvas-dark dark:text-ink-dark"
        style={[{ borderCurve: "continuous", borderColor: error ? colors.danger : focused ? colors.accent : colors.line }, style]}
      />
      {error ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{error}</Text> : null}
      {!error && hint ? <Text className="text-sm leading-5 text-muted dark:text-muted-dark">{hint}</Text> : null}
    </View>
  );
}
