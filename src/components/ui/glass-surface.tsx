import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { usePalette } from "@/theme/use-palette";

type Props = {
  children: ReactNode;
  tone?: "surface" | "bar";
  isInteractive?: boolean;
  borderRadius?: number;
  className?: string;
  style?: StyleProp<ViewStyle>;
};

const supportsNativeLiquidGlass =
  process.env.EXPO_OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

function useReduceTransparency() {
  const [reduced, setReduced] = useState(true);

  useEffect(() => {
    if (!supportsNativeLiquidGlass) return;
    let active = true;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then(enabled => {
        if (active) setReduced(enabled);
      })
      .catch(() => {
        if (active) setReduced(true);
      });
    const subscription = AccessibilityInfo.addEventListener("reduceTransparencyChanged", setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}

/**
 * Layered frosted glass surface with safe fallbacks:
 * - iOS 26+: native Liquid Glass when supported and Reduce Transparency is off.
 * - Web: CSS backdrop-filter with opaque fallback and prefers-reduced-transparency guard.
 * - Android / older iOS: nearly opaque surface with subtle specular border and shadow.
 */
export function GlassSurface({
  children,
  tone = "surface",
  isInteractive = false,
  borderRadius,
  className,
  style,
}: Props) {
  const colors = usePalette();
  const reduceTransparency = useReduceTransparency();
  const isBar = tone === "bar";
  const radiusStyle = borderRadius !== undefined ? { borderRadius, borderCurve: "continuous" as const } : undefined;

  if (supportsNativeLiquidGlass && !reduceTransparency) {
    return (
      <View
        className={className}
        style={[{ borderColor: colors.glass.border }, radiusStyle, style]}
      >
        <GlassView
          pointerEvents="none"
          glassEffectStyle="regular"
          isInteractive={isInteractive}
          colorScheme={colors.dark ? "dark" : "light"}
          style={[StyleSheet.absoluteFill, radiusStyle]}
        />
        {children}
      </View>
    );
  }

  if (process.env.EXPO_OS === "web") {
    const glassClass = isBar ? "glass-bar" : "glass-surface";
    return (
      <View
        className={className ? `${glassClass} ${className}` : glassClass}
        style={[{ borderColor: colors.glass.border }, radiusStyle, style]}
      >
        {children}
      </View>
    );
  }

  return (
    <View
      className={className}
      style={[
        {
          backgroundColor: isBar ? colors.glass.barFallback : colors.glass.surfaceFallback,
          borderColor: colors.glass.border,
        },
        radiusStyle,
        style,
      ]}
    >
      {children}
    </View>
  );
}
