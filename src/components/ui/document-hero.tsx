import { SymbolView } from "expo-symbols";
import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { gradients, tabularNums, type GradientPreset } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { StatusBadge } from "./status-badge";

export type HeroMetaItem = {
  label: string;
  value: string;
  tabular?: boolean;
};

type Props = {
  eyebrow: string;
  title: string;
  subtitle?: string;
  statusLabel?: string;
  metricLabel?: string;
  metricValue?: string;
  strikethroughMetric?: boolean;
  meta?: HeroMetaItem[];
  celebrate?: boolean;
  tone?: GradientPreset;
};

export function DocumentHero({
  eyebrow,
  title,
  subtitle,
  statusLabel,
  metricLabel,
  metricValue,
  strikethroughMetric,
  meta,
  celebrate,
  tone = "emerald",
}: Props) {
  const colors = usePalette();
  const preset = gradients[tone];
  const reduced = useReducedMotion();
  const badgeScale = useSharedValue(celebrate && !reduced ? 0.85 : 1);
  const badgeOpacity = useSharedValue(celebrate ? 0 : 1);

  useEffect(() => {
    if (!celebrate) return;
    badgeOpacity.set(withTiming(1, { duration: 220 }));
    if (!reduced) {
      badgeScale.set(withSpring(1, { duration: 360, dampingRatio: 0.72, reduceMotion: ReduceMotion.System }));
    }
  }, [celebrate, reduced, badgeOpacity, badgeScale]);

  const badgeStyle = useAnimatedStyle(() => ({
    opacity: badgeOpacity.get(),
    transform: [{ scale: badgeScale.get() }],
  }));

  return (
    <View
      className="overflow-hidden rounded-3xl p-6"
      style={{
        borderCurve: "continuous",
        backgroundColor: preset.fallback,
        backgroundImage: preset.css,
        boxShadow: preset.glow,
      }}
    >
      {/* Restrained diffused ambient light wash positioned away from primary copy */}
      <View
        pointerEvents="none"
        className="absolute inset-0"
        style={{ backgroundImage: preset.orb }}
      />

      <View className="gap-6">
        <View className="flex-row items-start justify-between gap-4">
          <View className="min-w-0 flex-1 gap-1">
            {celebrate ? (
              <Animated.View
                style={[
                  badgeStyle,
                  {
                    backgroundColor: colors.glass.heroChipFill,
                    borderColor: colors.glass.heroChipBorder,
                    borderWidth: 1,
                  },
                ]}
                className="mb-1 flex-row items-center gap-2 self-start rounded-full px-2 py-1"
              >
                <SymbolView
                  name={{ ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" }}
                  size={14}
                  tintColor={colors.heroink}
                />
                <Text className="text-meta font-bold text-heroink">{eyebrow}</Text>
              </Animated.View>
            ) : (
              <Text
                className="text-meta font-semibold uppercase tracking-widest"
                style={{ color: "rgba(255, 255, 255, 0.80)" }}
              >
                {eyebrow}
              </Text>
            )}
            <Text selectable className="text-heading font-bold tracking-tight text-heroink">
              {title}
            </Text>
            {subtitle ? (
              <Text selectable className="text-meta font-medium" style={{ color: "rgba(255, 255, 255, 0.82)" }}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {statusLabel ? <StatusBadge label={statusLabel} tone="hero" /> : null}
        </View>

        {metricValue ? (
          <View className="gap-1">
            {metricLabel ? (
              <Text className="text-meta font-medium" style={{ color: "rgba(255, 255, 255, 0.82)" }}>
                {metricLabel}
              </Text>
            ) : null}
            <Text
              selectable
              className={`text-metric font-bold tracking-tight text-heroink ${
                strikethroughMetric ? "line-through opacity-80" : ""
              }`}
              style={tabularNums}
            >
              {metricValue}
            </Text>
          </View>
        ) : null}

        {meta && meta.length > 0 ? (
          <View
            className="flex-row flex-wrap items-center gap-x-6 gap-y-4 border-t pt-4"
            style={{ borderTopColor: "rgba(255, 255, 255, 0.22)" }}
          >
            {meta.map(item => (
              <View key={item.label} className="gap-1">
                <Text className="text-meta font-medium" style={{ color: "rgba(255, 255, 255, 0.78)" }}>
                  {item.label}
                </Text>
                <Text
                  className="text-body font-bold text-heroink"
                  style={item.tabular ? tabularNums : undefined}
                >
                  {item.value}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}
