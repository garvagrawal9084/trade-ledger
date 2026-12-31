import type { TextStyle, ViewStyle } from "react-native";
import typeScaleJson from "./type-scale.json";

/** Shared tabular numeral style for aligned currency, quantities, and dates. */
export const tabularNums: TextStyle = { fontVariant: ["tabular-nums"] };

/** Continuous Apple-style corner smoothing helper for non-capsule radii. */
export const continuousCurve: ViewStyle = { borderCurve: "continuous" };

/** Compact 4-role type scale shared with Tailwind via src/theme/type-scale.json. */
export const typeScale = typeScaleJson;
export type TextRole = keyof typeof typeScale;

/** 8-point spacing grid with 4px compact detail increment. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  "2xl": 40,
  "3xl": 48,
  "4xl": 64,
  "5xl": 80,
} as const;

export type GradientPreset = "emerald" | "cobalt" | "violet" | "amber" | "sky" | "rose";

export const gradients: Record<GradientPreset, { css: string; fallback: string; glow: string; orb: string }> = {
  emerald: {
    css: "linear-gradient(145deg, #047857 0%, #059669 48%, #0F766E 100%)",
    fallback: "#059669",
    glow: "0 16px 36px rgba(5, 150, 105, 0.22), 0 4px 12px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.24)",
    orb: "radial-gradient(circle at 82% 16%, rgba(167, 243, 208, 0.34) 0%, rgba(167, 243, 208, 0.06) 44%, transparent 72%)",
  },
  cobalt: {
    css: "linear-gradient(145deg, #1E40AF 0%, #2563EB 54%, #1D4ED8 100%)",
    fallback: "#2563EB",
    glow: "0 16px 36px rgba(37, 99, 235, 0.20), 0 4px 12px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.22)",
    orb: "radial-gradient(circle at 82% 16%, rgba(191, 219, 254, 0.34) 0%, rgba(191, 219, 254, 0.06) 44%, transparent 72%)",
  },
  violet: {
    css: "linear-gradient(145deg, #5B21B6 0%, #6D28D9 54%, #7C3AED 100%)",
    fallback: "#6D28D9",
    glow: "0 16px 36px rgba(109, 40, 217, 0.18), 0 4px 12px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.22)",
    orb: "radial-gradient(circle at 82% 16%, rgba(221, 214, 254, 0.32) 0%, rgba(221, 214, 254, 0.06) 44%, transparent 72%)",
  },
  amber: {
    css: "linear-gradient(145deg, #B45309 0%, #D97706 100%)",
    fallback: "#D97706",
    glow: "0 12px 28px rgba(180, 83, 9, 0.18), 0 2px 8px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.24)",
    orb: "radial-gradient(circle at 82% 16%, rgba(254, 243, 199, 0.32) 0%, transparent 66%)",
  },
  sky: {
    css: "linear-gradient(145deg, #0369A1 0%, #0284C7 54%, #0F766E 100%)",
    fallback: "#0284C7",
    glow: "0 16px 36px rgba(2, 132, 199, 0.20), 0 4px 12px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.24)",
    orb: "radial-gradient(circle at 82% 16%, rgba(186, 230, 253, 0.34) 0%, rgba(186, 230, 253, 0.06) 44%, transparent 72%)",
  },
  rose: {
    css: "linear-gradient(145deg, #9F1239 0%, #BE123C 54%, #E11D48 100%)",
    fallback: "#BE123C",
    glow: "0 16px 36px rgba(190, 18, 60, 0.20), 0 4px 12px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.22)",
    orb: "radial-gradient(circle at 82% 16%, rgba(254, 205, 211, 0.30) 0%, transparent 66%)",
  },
};

export const tileGradients: Record<GradientPreset, { css: string; fallback: string; shadow: string }> = {
  emerald: {
    css: "linear-gradient(145deg, #10B981 0%, #059669 100%)",
    fallback: "#059669",
    shadow: "0 4px 12px rgba(5, 150, 105, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.28)",
  },
  cobalt: {
    css: "linear-gradient(145deg, #3B82F6 0%, #2563EB 100%)",
    fallback: "#2563EB",
    shadow: "0 4px 12px rgba(37, 99, 235, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.28)",
  },
  violet: {
    css: "linear-gradient(145deg, #8B5CF6 0%, #6D28D9 100%)",
    fallback: "#6D28D9",
    shadow: "0 4px 12px rgba(109, 40, 217, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.28)",
  },
  amber: {
    css: "linear-gradient(145deg, #F59E0B 0%, #D97706 100%)",
    fallback: "#D97706",
    shadow: "0 4px 12px rgba(217, 119, 6, 0.20), inset 0 1px 0 rgba(255, 255, 255, 0.30)",
  },
  sky: {
    css: "linear-gradient(145deg, #0EA5E9 0%, #0284C7 100%)",
    fallback: "#0284C7",
    shadow: "0 4px 12px rgba(2, 132, 199, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.30)",
  },
  rose: {
    css: "linear-gradient(145deg, #F43F5E 0%, #BE123C 100%)",
    fallback: "#BE123C",
    shadow: "0 4px 12px rgba(190, 18, 60, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.28)",
  },
};

export const primaryButtonGradient = {
  css: "linear-gradient(145deg, #059669 0%, #047857 100%)",
  fallback: "#059669",
};

export type GlassTokens = {
  surfaceFill: string;
  surfaceFallback: string;
  barFill: string;
  barFallback: string;
  border: string;
  highlightBorder: string;
  heroChipFill: string;
  heroChipBorder: string;
};

const lightGlass: GlassTokens = {
  surfaceFill: "rgba(255, 255, 255, 0.78)",
  surfaceFallback: "rgba(255, 255, 255, 0.96)",
  barFill: "rgba(255, 255, 255, 0.82)",
  barFallback: "#FFFFFF",
  border: "rgba(15, 23, 42, 0.08)",
  highlightBorder: "rgba(255, 255, 255, 0.72)",
  heroChipFill: "rgba(255, 255, 255, 0.18)",
  heroChipBorder: "rgba(255, 255, 255, 0.24)",
};

const darkGlass: GlassTokens = {
  surfaceFill: "rgba(19, 29, 49, 0.76)",
  surfaceFallback: "rgba(19, 29, 49, 0.96)",
  barFill: "rgba(19, 29, 49, 0.80)",
  barFallback: "#131D31",
  border: "rgba(226, 232, 240, 0.12)",
  highlightBorder: "rgba(255, 255, 255, 0.08)",
  heroChipFill: "rgba(255, 255, 255, 0.16)",
  heroChipBorder: "rgba(255, 255, 255, 0.22)",
};

export function getGlassTokens(dark: boolean): GlassTokens {
  return dark ? darkGlass : lightGlass;
}

export type AmbientOrbs = {
  primary: string;
  secondary: string;
};

const lightAmbient: AmbientOrbs = {
  primary: "radial-gradient(circle at 22% 0%, rgba(16, 185, 129, 0.12) 0%, rgba(16, 185, 129, 0.03) 42%, transparent 72%)",
  secondary: "radial-gradient(circle at 88% 8%, rgba(37, 99, 235, 0.08) 0%, rgba(37, 99, 235, 0.02) 40%, transparent 70%)",
};

const darkAmbient: AmbientOrbs = {
  primary: "radial-gradient(circle at 22% 0%, rgba(16, 185, 129, 0.20) 0%, rgba(16, 185, 129, 0.05) 42%, transparent 72%)",
  secondary: "radial-gradient(circle at 88% 8%, rgba(56, 189, 248, 0.14) 0%, rgba(56, 189, 248, 0.03) 40%, transparent 70%)",
};

export function getAmbientOrbs(dark: boolean): AmbientOrbs {
  return dark ? darkAmbient : lightAmbient;
}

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
  card: "0 4px 16px rgba(15, 23, 42, 0.05), 0 1px 2px rgba(15, 23, 42, 0.03), inset 0 1px 0 rgba(255, 255, 255, 0.72)",
  raised: "0 12px 32px rgba(15, 23, 42, 0.08), 0 2px 6px rgba(15, 23, 42, 0.04)",
  hero: gradients.emerald.glow,
  primaryButton: "0 8px 20px rgba(5, 150, 105, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.24)",
  secondaryButton: "0 2px 6px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.85)",
  subtleButton: "0 2px 8px rgba(5, 150, 105, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.75)",
  fieldFocus: "0 0 0 3px rgba(5, 150, 105, 0.16)",
  fieldError: "0 0 0 3px rgba(225, 29, 72, 0.16)",
  bottomBar: "0 -8px 24px rgba(15, 23, 42, 0.06)",
  pill: "0 2px 8px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.85)",
};

const darkShadows: ThemeShadows = {
  card: "0 6px 20px rgba(0, 0, 0, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.05)",
  raised: "0 12px 28px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
  hero: "0 16px 36px rgba(5, 150, 105, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.20)",
  primaryButton: "0 8px 20px rgba(16, 185, 129, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.24)",
  secondaryButton: "inset 0 1px 0 rgba(255, 255, 255, 0.07)",
  subtleButton: "inset 0 1px 0 rgba(52, 211, 153, 0.14)",
  fieldFocus: "0 0 0 3px rgba(52, 211, 153, 0.22)",
  fieldError: "0 0 0 3px rgba(251, 113, 133, 0.22)",
  bottomBar: "0 -10px 28px rgba(0, 0, 0, 0.38)",
  pill: "0 2px 8px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
};

export function getThemeShadows(dark: boolean): ThemeShadows {
  return dark ? darkShadows : lightShadows;
}
