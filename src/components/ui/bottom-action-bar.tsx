import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePalette } from "@/theme/use-palette";
import { GlassSurface } from "./glass-surface";

type Props = {
  children: ReactNode;
  maxWidthClass?: "max-w-2xl" | "max-w-3xl";
};

/** Thumb-zone sticky bottom action bar with layered glass backdrop and safe-area padding. */
export function BottomActionBar({ children, maxWidthClass = "max-w-2xl" }: Props) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();

  return (
    <GlassSurface
      tone="bar"
      className="border-t px-4 pt-4"
      style={{
        borderTopColor: colors.glass.border,
        paddingBottom: Math.max(insets.bottom, 16),
        boxShadow: colors.shadows.bottomBar,
      }}
    >
      <View className={`w-full ${maxWidthClass} self-center gap-2`}>{children}</View>
    </GlassSurface>
  );
}
