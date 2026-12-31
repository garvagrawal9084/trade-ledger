import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePalette } from "@/theme/use-palette";

type Props = {
  children: ReactNode;
  maxWidthClass?: "max-w-2xl" | "max-w-3xl";
};

/** Thumb-zone sticky bottom action bar with safe-area padding and tinted elevation. */
export function BottomActionBar({ children, maxWidthClass = "max-w-2xl" }: Props) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();

  return (
    <View
      className="border-t border-line bg-panel px-4 pt-3 dark:border-line-dark dark:bg-panel-dark"
      style={{
        paddingBottom: Math.max(insets.bottom, 12),
        boxShadow: colors.shadows.bottomBar,
      }}
    >
      <View className={`w-full ${maxWidthClass} self-center gap-2`}>{children}</View>
    </View>
  );
}
