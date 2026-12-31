import type { TextStyle, ViewStyle } from "react-native";

/** Shared tabular numeral style for aligned currency, quantities, and dates. */
export const tabularNums: TextStyle = { fontVariant: ["tabular-nums"] };

/** Continuous Apple-style corner smoothing helper for non-capsule radii. */
export const continuousCurve: ViewStyle = { borderCurve: "continuous" };

/** 4/8-point grid spacing reference matching design.md. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export type GradientPreset = "emerald" | "cobalt" | "violet" | "amber" | "sky" | "rose";

export const gradients: Record<GradientPreset, { css: string; fallback: string; glow: string }> = {
  emerald: {
    css: "linear-gradient(135deg, #059669 0%, #0D9488 55%, #0284C7 100%)",
    fallback: "#059669",
    glow: "0 14px 30px rgba(5, 150, 105, 0.30), 0 4px 12px rgba(2, 132, 199, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.28)",
  },
  cobalt: {
    css: "linear-gradient(135deg, #1D4ED8 0%, #2563EB 52%, #4F46E5 100%)",
    fallback: "#2563EB",
    glow: "0 14px 30px rgba(37, 99, 235, 0.30), 0 4px 12px rgba(79, 70, 229, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.26)",
  },
  violet: {
    css: "linear-gradient(135deg, #6D28D9 0%, #7C3AED 55%, #DB2777 100%)",
    fallback: "#7C3AED",
    glow: "0 14px 30px rgba(124, 58, 237, 0.30), 0 4px 12px rgba(219, 39, 119, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.28)",
  },
  amber: {
    css: "linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)",
    fallback: "#EA580C",
    glow: "0 10px 22px rgba(234, 88, 12, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.30)",
  },
  sky: {
    css: "linear-gradient(135deg, #0EA5E9 0%, #2563EB 100%)",
    fallback: "#0284C7",
    glow: "0 10px 22px rgba(14, 165, 233, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.30)",
  },
  rose: {
    css: "linear-gradient(135deg, #BE123C 0%, #E11D48 55%, #F97316 100%)",
    fallback: "#E11D48",
    glow: "0 14px 30px rgba(225, 29, 72, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.24)",
  },
};

export const tileGradients: Record<GradientPreset, { css: string; fallback: string; shadow: string }> = {
  emerald: {
    css: "linear-gradient(135deg, #10B981 0%, #059669 100%)",
    fallback: "#059669",
    shadow: "0 6px 14px rgba(16, 185, 129, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.35)",
  },
  cobalt: {
    css: "linear-gradient(135deg, #3B82F6 0%, #4F46E5 100%)",
    fallback: "#2563EB",
    shadow: "0 6px 14px rgba(59, 130, 246, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.35)",
  },
  violet: {
    css: "linear-gradient(135deg, #8B5CF6 0%, #7C3AED 100%)",
    fallback: "#7C3AED",
    shadow: "0 6px 14px rgba(139, 92, 246, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.35)",
  },
  amber: {
    css: "linear-gradient(135deg, #FBBF24 0%, #EA580C 100%)",
    fallback: "#EA580C",
    shadow: "0 6px 14px rgba(245, 158, 11, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.38)",
  },
  sky: {
    css: "linear-gradient(135deg, #38BDF8 0%, #0284C7 100%)",
    fallback: "#0284C7",
    shadow: "0 6px 14px rgba(14, 165, 233, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.38)",
  },
  rose: {
    css: "linear-gradient(135deg, #FB7185 0%, #E11D48 100%)",
    fallback: "#E11D48",
    shadow: "0 6px 14px rgba(225, 29, 72, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.35)",
  },
};

export const primaryButtonGradient = {
  css: "linear-gradient(135deg, #059669 0%, #0D9488 100%)",
  fallback: "#059669",
};

export type ThemeShadows = {
  card: string;
  raised: string;
  hero: string;
  primaryButton: string;
  secondaryButton: string;
  subtleButton: string;
  fieldFocus: string;
  fieldError: string;
  bottomBar: string;
  pill: string;
};

const lightShadows: ThemeShadows = {
  card: "0 4px 16px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.04)",
  raised: "0 12px 28px rgba(15, 23, 42, 0.10), 0 2px 6px rgba(15, 23, 42, 0.04)",
  hero: gradients.emerald.glow,
  primaryButton: "0 8px 20px rgba(5, 150, 105, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.30)",
  secondaryButton: "0 2px 6px rgba(15, 23, 42, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
  subtleButton: "0 2px 8px rgba(5, 150, 105, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.8)",
  fieldFocus: "0 0 0 3px rgba(5, 150, 105, 0.18)",
  fieldError: "0 0 0 3px rgba(225, 29, 72, 0.16)",
  bottomBar: "0 -8px 24px rgba(15, 23, 42, 0.07)",
  pill: "0 2px 8px rgba(15, 23, 42, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
};

const darkShadows: ThemeShadows = {
  card: "0 6px 20px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.04)",
  raised: "0 12px 28px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
  hero: "0 16px 34px rgba(5, 150, 105, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.22)",
  primaryButton: "0 8px 22px rgba(16, 185, 129, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.28)",
  secondaryButton: "inset 0 1px 0 rgba(255, 255, 255, 0.07)",
  subtleButton: "inset 0 1px 0 rgba(52, 211, 153, 0.14)",
  fieldFocus: "0 0 0 3px rgba(52, 211, 153, 0.24)",
  fieldError: "0 0 0 3px rgba(251, 113, 133, 0.22)",
  bottomBar: "0 -10px 28px rgba(0, 0, 0, 0.42)",
  pill: "0 2px 8px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
};

export function getThemeShadows(dark: boolean): ThemeShadows {
  return dark ? darkShadows : lightShadows;
}
