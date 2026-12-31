import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { View } from "react-native";
import { tileGradients, type GradientPreset } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

type Props = {
  icon: SymbolViewProps["name"];
  tone?: GradientPreset;
  size?: "sm" | "md" | "lg";
};

const boxSize = {
  sm: { box: 40, icon: 19, radius: 12 },
  md: { box: 46, icon: 22, radius: 14 },
  lg: { box: 52, icon: 25, radius: 16 },
} as const;

export function IconTile({ icon, tone = "emerald", size = "md" }: Props) {
  const colors = usePalette();
  const preset = tileGradients[tone];
  const dim = boxSize[size];

  return (
    <View
      style={{
        width: dim.box,
        height: dim.box,
        borderRadius: dim.radius,
        borderCurve: "continuous",
        backgroundColor: preset.fallback,
        backgroundImage: preset.css,
        boxShadow: preset.shadow,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <SymbolView name={icon} size={dim.icon} tintColor={colors.heroink} />
    </View>
  );
}
