import { Link, type Href } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Pressable, Text, View } from "react-native";
import type { GradientPreset } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { IconTile } from "./icon-tile";

export type NavItem = {
  title: string;
  description: string;
  href: Href;
  icon: SymbolViewProps["name"];
  tone: GradientPreset;
  testID?: string;
};

export function GroupedNavRow({ item, isLast }: { item: NavItem; isLast: boolean }) {
  const colors = usePalette();

  return (
    <Link href={item.href} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={item.title}
        testID={item.testID}
        className={`flex-row items-center gap-4 p-4 active:bg-surface dark:active:bg-surface-dark ${
          isLast ? "" : "border-b border-line dark:border-line-dark"
        }`}
      >
        <IconTile icon={item.icon} tone={item.tone} size="sm" />
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body font-bold text-ink dark:text-ink-dark">
            {item.title}
          </Text>
          <Text className="text-meta text-muted dark:text-muted-dark" numberOfLines={2}>
            {item.description}
          </Text>
        </View>
        <SymbolView
          name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
          size={14}
          tintColor={colors.muted}
        />
      </Pressable>
    </Link>
  );
}

export function GroupedNavCard({ title, items }: { title?: string; items: NavItem[] }) {
  const colors = usePalette();

  return (
    <View className="gap-2">
      {title ? (
        <Text
          className="px-1 text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
          accessibilityRole="header"
        >
          {title}
        </Text>
      ) : null}
      <View
        className="overflow-hidden rounded-3xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
        style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
      >
        {items.map((item, index) => (
          <GroupedNavRow key={item.title} item={item} isLast={index === items.length - 1} />
        ))}
      </View>
    </View>
  );
}
