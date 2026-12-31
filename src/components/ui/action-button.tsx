import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { ActivityIndicator, Pressable, Text, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { primaryButtonGradient } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

const PRESS_EASE = Easing.bezier(0.23, 1, 0.32, 1);

type Props = {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  secondary?: boolean;
  subtle?: boolean;
  destructive?: boolean;
  warm?: boolean;
  compact?: boolean;
  icon?: SymbolViewProps["name"];
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

export function ActionButton({
  label,
  accessibilityLabel,
  onPress,
  secondary,
  subtle,
  destructive,
  warm,
  compact,
  icon,
  disabled,
  busy,
  testID,
  style,
}: Props) {
  const colors = usePalette();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const isDisabled = !!disabled || !!busy;
  const isPrimary = !secondary && !subtle && !destructive && !warm;

  const foreground = destructive
    ? colors.danger
    : warm
      ? colors.warning
      : subtle
        ? colors.accent
        : secondary
          ? colors.ink
          : colors.heroink;

  const surfaceClass = destructive
    ? "bg-dangersoft dark:bg-dangersoft-dark"
    : warm
      ? "border border-warningborder bg-warningtint dark:border-warningborder-dark dark:bg-warningtint-dark"
      : subtle
        ? "border border-accentborder bg-accenttint dark:border-accentborder-dark dark:bg-accenttint-dark"
        : secondary
          ? "border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
          : "";

  const shadow = destructive
    ? undefined
    : warm
      ? colors.shadows.secondaryButton
      : subtle
        ? colors.shadows.subtleButton
        : secondary
          ? colors.shadows.secondaryButton
          : colors.shadows.primaryButton;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  function handlePressIn() {
    if (reduced || isDisabled) return;
    scale.set(withTiming(0.97, { duration: 110, easing: PRESS_EASE }));
  }

  function handlePressOut() {
    if (reduced) return;
    scale.set(withTiming(1, { duration: 160, easing: PRESS_EASE }));
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: !!busy }}
      testID={testID}
      disabled={isDisabled}
      pressRetentionOffset={8}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={style}
      className={disabled && !busy ? "opacity-40" : "active:opacity-90"}
    >
      <Animated.View
        className={`flex-row items-center justify-center gap-2 rounded-2xl px-4 ${
          compact ? "min-h-12 py-2.5" : "min-h-14 py-3"
        } ${surfaceClass}`}
        style={[
          {
            borderCurve: "continuous",
            boxShadow: shadow,
            ...(isPrimary
              ? {
                  backgroundColor: primaryButtonGradient.fallback,
                  backgroundImage: primaryButtonGradient.css,
                }
              : null),
          },
          animatedStyle,
        ]}
      >
        {busy ? (
          <ActivityIndicator color={foreground} size="small" />
        ) : icon ? (
          <SymbolView name={icon} size={compact ? 17 : 19} tintColor={foreground} />
        ) : null}
        <Text
          className={`flex-shrink text-center font-bold ${compact ? "text-sm" : "text-base"}`}
          style={{ color: foreground }}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}
