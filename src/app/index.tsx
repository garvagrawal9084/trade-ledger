import { Link, type Href } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePalette } from "@/theme/use-palette";

type Destination = { title: string; description: string; href: Href; icon: SymbolViewProps["name"] };

const directories: Destination[] = [
  { title: "Suppliers", description: "Companies you purchase from", href: "/purchases/suppliers", icon: { ios: "building.2", android: "storefront", web: "storefront" } },
  { title: "Delivery drivers", description: "Drivers you manage sales with", href: "/sales/drivers", icon: { ios: "truck.box", android: "local_shipping", web: "local_shipping" } },
];

export default function Index() {
  const colors = usePalette();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView className="flex-1 bg-canvas dark:bg-canvas-dark" contentInsetAdjustmentBehavior="automatic"
      contentContainerClassName="w-full max-w-2xl self-center gap-8 px-5 pt-6"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 12 }}>
      <View className="gap-2">
        <Text className="text-[34px] font-bold tracking-tight text-ink dark:text-ink-dark" accessibilityRole="header">Master data</Text>
        <Text className="text-base leading-6 text-muted dark:text-muted-dark">Manage the products and people behind your daily transactions.</Text>
      </View>

      <Link href="/purchases/new" asChild>
        <Pressable accessibilityRole="link" accessibilityLabel="New purchase invoice" testID="new-purchase-invoice"
          className="min-h-16 flex-row items-center justify-between gap-3 rounded-2xl bg-accent p-4 active:opacity-75 dark:bg-accent-dark" style={{ borderCurve: "continuous" }}>
          <View className="flex-1 flex-row items-center gap-3">
            <SymbolView name={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }} tintColor={colors.onaccent} size={24} />
            <Text className="flex-shrink text-base font-semibold" style={{ color: colors.onaccent }}>New purchase invoice</Text>
          </View>
          <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} tintColor={colors.onaccent} size={20} />
        </Pressable>
      </Link>

      <Link href="/purchases/history" asChild><Pressable accessibilityRole="link" className="min-h-14 flex-row items-center justify-between rounded-xl border border-line bg-panel px-4 dark:border-line-dark dark:bg-panel-dark"><Text className="font-semibold text-ink dark:text-ink-dark">Purchase history</Text><SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={20} tintColor={colors.muted} /></Pressable></Link>

      <Link href="/purchases/products" asChild>
        <Pressable accessibilityRole="link" accessibilityLabel="Product catalog"
          className="gap-6 rounded-3xl bg-hero p-5 active:opacity-80" style={{ borderCurve: "continuous" }}>
          <View className="flex-row items-center justify-between gap-4">
            <View className="h-14 w-14 items-center justify-center rounded-2xl bg-herosoft" style={{ borderCurve: "continuous" }}>
              <SymbolView name={{ ios: "shippingbox", android: "inventory_2", web: "inventory_2" }} size={28} tintColor={colors.heroink} />
            </View>
            <View className="h-10 w-10 items-center justify-center rounded-full bg-heroink">
              <SymbolView name={{ ios: "arrow.right", android: "arrow_forward", web: "arrow_forward" }} size={20} tintColor={colors.hero} />
            </View>
          </View>
          <View className="gap-2">
            <Text className="text-2xl font-bold tracking-tight text-heroink">Product catalog</Text>
            <Text className="text-base leading-6 text-heromuted">Manage items, purchase and sale prices, and company LESS.</Text>
          </View>
        </Pressable>
      </Link>

      <View className="gap-3">
        <Text className="text-lg font-semibold text-ink dark:text-ink-dark" accessibilityRole="header">Directories</Text>
        <View className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark" style={{ borderCurve: "continuous" }}>
          {directories.map((destination, index) => (
            <Link key={destination.title} href={destination.href} asChild>
              <Pressable accessibilityRole="link" accessibilityLabel={destination.title}
                className={`min-h-24 flex-row items-center gap-4 px-4 py-4 active:opacity-70 ${index < directories.length - 1 ? "border-b border-line dark:border-line-dark" : ""}`}>
                <View className="h-12 w-12 items-center justify-center rounded-xl bg-accentsoft dark:bg-accentsoft-dark" style={{ borderCurve: "continuous" }}>
                  <SymbolView name={destination.icon} tintColor={colors.accent} size={24} />
                </View>
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-base font-semibold text-ink dark:text-ink-dark">{destination.title}</Text>
                  <Text className="text-sm leading-5 text-muted dark:text-muted-dark">{destination.description}</Text>
                </View>
                <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={18} tintColor={colors.muted} />
              </Pressable>
            </Link>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}
