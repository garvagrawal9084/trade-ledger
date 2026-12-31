import { View } from "react-native";
import { usePalette } from "@/theme/use-palette";

/**
 * Quiet radial ambient glow placed behind the top edge of focal screens.
 * Strongest tint stays away from body copy, form controls, and dense tables.
 */
export function AmbientBackdrop() {
  const colors = usePalette();

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute left-0 right-0 top-0"
      style={{ height: 360 }}
    >
      <View
        className="absolute inset-0"
        style={{ backgroundImage: colors.ambient.primary }}
      />
      <View
        className="absolute inset-0"
        style={{ backgroundImage: colors.ambient.secondary }}
      />
    </View>
  );
}
