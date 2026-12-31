import { Text, View } from "react-native";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

export type BadgeTone = "accent" | "cobalt" | "violet" | "warning" | "danger" | "neutral" | "hero";

type Props = {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  tabular?: boolean;
};

const containerClasses: Record<BadgeTone, string> = {
  accent: "bg-accentsoft dark:bg-accentsoft-dark",
  cobalt: "bg-cobaltsoft dark:bg-cobaltsoft-dark",
  violet: "bg-violetsoft dark:bg-violetsoft-dark",
  warning: "bg-warningsoft dark:bg-warningsoft-dark",
  danger: "bg-dangersoft dark:bg-dangersoft-dark",
  neutral: "bg-surface dark:bg-surface-dark",
  hero: "",
};

const textClasses: Record<BadgeTone, string> = {
  accent: "text-accent dark:text-accent-dark",
  cobalt: "text-cobalt dark:text-cobalt-dark",
  violet: "text-violet dark:text-violet-dark",
  warning: "text-warning dark:text-warning-dark",
  danger: "text-danger dark:text-danger-dark",
  neutral: "text-muted dark:text-muted-dark",
  hero: "text-heroink",
};

const dotClasses: Record<BadgeTone, string> = {
  accent: "bg-accent dark:bg-accent-dark",
  cobalt: "bg-cobalt dark:bg-cobalt-dark",
  violet: "bg-violet dark:bg-violet-dark",
  warning: "bg-warning dark:bg-warning-dark",
  danger: "bg-danger dark:bg-danger-dark",
  neutral: "bg-muted dark:bg-muted-dark",
  hero: "bg-heroink",
};

export function StatusBadge({ label, tone = "neutral", dot, tabular }: Props) {
  const colors = usePalette();

  return (
    <View
      className={`flex-row items-center gap-1 self-start rounded-full px-2 py-1 ${containerClasses[tone]}`}
      style={
        tone === "hero"
          ? {
              backgroundColor: colors.glass.heroChipFill,
              borderColor: colors.glass.heroChipBorder,
              borderWidth: 1,
            }
          : undefined
      }
    >
      {dot ? <View className={`h-1.5 w-1.5 rounded-full ${dotClasses[tone]}`} /> : null}
      <Text
        className={`text-meta font-semibold ${textClasses[tone]}`}
        style={tabular ? tabularNums : undefined}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}
