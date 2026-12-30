import { Link, type Href } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePalette } from "@/theme/use-palette";

const destinations: { title: string; description: string; href: Href; icon: SymbolViewProps["name"] }[] = [
  { title: "Product catalog", description: "Manage items, unit prices and company LESS.", href: "/purchases/products", icon: { ios: "shippingbox", android: "inventory_2", web: "inventory_2" } },
  { title: "Suppliers", description: "Manage the companies you purchase from.", href: "/purchases/suppliers", icon: { ios: "building.2", android: "storefront", web: "storefront" } },
  { title: "Delivery drivers", description: "Manage your driver directory.", href: "/sales/drivers", icon: { ios: "person.2", android: "local_shipping", web: "local_shipping" } },
];

export default function Index() {
  const colors = usePalette();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView className="flex-1 bg-canvas dark:bg-canvas-dark" contentInsetAdjustmentBehavior="automatic"
      contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pt-6"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 12 }}>
      <View className="gap-2">
        <Text className="text-2xl font-bold text-ink dark:text-ink-dark">Master data</Text>
        <Text className="text-base leading-6 text-muted dark:text-muted-dark">Maintain the products, suppliers and drivers used in daily transactions.</Text>
      </View>
      <View className="overflow-hidden rounded-2xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark" style={{ borderCurve: "continuous" }}>
        {destinations.map((destination, index) => (
          <Link key={destination.title} href={destination.href} asChild>
            <Pressable accessibilityRole="link" accessibilityLabel={destination.title}
              className={`min-h-24 flex-row items-center gap-4 px-4 py-5 active:opacity-70 ${index < destinations.length - 1 ? "border-b border-line dark:border-line-dark" : ""}`}>
              <View className="h-14 w-14 items-center justify-center rounded-xl bg-accentsoft dark:bg-accentsoft-dark" style={{ borderCurve: "continuous" }}>
                <SymbolView name={destination.icon} tintColor={colors.accent} size={26} />
              </View>
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-lg font-semibold text-ink dark:text-ink-dark">{destination.title}</Text>
                <Text className="text-sm leading-5 text-muted dark:text-muted-dark">{destination.description}</Text>
              </View>
              <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={20} tintColor={colors.muted} />
            </Pressable>
          </Link>
        ))}
      </View>
    </ScrollView>
  );
}
