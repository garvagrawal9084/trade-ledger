import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native";
import { usePalette } from "@/theme/use-palette";

type Props = TextInputProps & {
  label?: string;
  error?: string;
  hint?: string;
  leadingIcon?: SymbolViewProps["name"];
  clearable?: boolean;
  compact?: boolean;
  onClear?: () => void;
};

export function FormField({
  label,
  error,
  hint,
  leadingIcon,
  clearable,
  compact,
  onClear,
  onFocus,
  onBlur,
  style,
  value,
  accessibilityLabel,
  ...inputProps
}: Props) {
  const colors = usePalette();
  const [focused, setFocused] = useState(false);

  const borderColor = error ? colors.danger : focused ? colors.accent : colors.line;
  const ringShadow = error
    ? colors.shadows.fieldError
    : focused
      ? colors.shadows.fieldFocus
      : undefined;

  return (
    <View className={compact ? "gap-1" : "gap-2"}>
      {label ? (
        <Text className={`${compact ? "text-meta" : "text-body"} font-semibold text-ink dark:text-ink-dark`}>{label}</Text>
      ) : null}
      <View
        className={`${compact ? "min-h-12 px-3" : "min-h-14 px-4"} flex-row gap-2 rounded-xl border bg-panel dark:bg-panel-dark ${
          inputProps.multiline ? "items-start" : "items-center"
        }`}
        style={{ borderCurve: "continuous", borderColor, boxShadow: ringShadow }}
      >
        {leadingIcon ? (
          <SymbolView
            name={leadingIcon}
            size={18}
            tintColor={focused ? colors.accent : colors.muted}
          />
        ) : null}
        <TextInput
          {...inputProps}
          value={value}
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
          onFocus={event => { setFocused(true); onFocus?.(event); }}
          onBlur={event => { setFocused(false); onBlur?.(event); }}
          className={`${compact ? "min-h-12" : "min-h-14"} flex-1 py-2 text-body text-ink dark:text-ink-dark`}
          style={style}
        />
        {clearable && typeof value === "string" && value.length > 0 && onClear ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear text"
            onPress={onClear}
            hitSlop={8}
            className="min-h-11 min-w-11 items-center justify-center active:opacity-60"
          >
            <SymbolView
              name={{ ios: "xmark.circle.fill", android: "cancel", web: "cancel" }}
              size={18}
              tintColor={colors.muted}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
          {error}
        </Text>
      ) : null}
      {!error && hint ? (
        <Text className="text-meta text-muted dark:text-muted-dark">{hint}</Text>
      ) : null}
    </View>
  );
}
