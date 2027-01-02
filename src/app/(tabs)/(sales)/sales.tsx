import { router } from "expo-router";
import { ScrollView, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { GroupedNavCard, type NavItem } from "@/components/ui/grouped-nav-row";

const dispatchItems: NavItem[] = [
  {
    title: "Stock inventory",
    description: "Check bread available for dispatch",
    href: "/reports/stock",
    icon: { ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" },
    tone: "violet",
    testID: "stock-inventory-link",
  },
  {
    title: "Sales report",
    description: "Daily settled sales, returns and pending dispatches",
    href: "/reports/sales",
    icon: { ios: "chart.bar.fill", android: "analytics", web: "analytics" },
    tone: "emerald",
  },
  {
    title: "Driver dispatches",
    description: "Assign stock, record good & damaged returns & finalize invoices",
    href: "/sales/dispatches",
    icon: { ios: "truck.box.fill", android: "local_shipping", web: "local_shipping" },
    tone: "sky",
    testID: "driver-dispatches-link",
  },
  {
    title: "Damaged returns & handovers",
    description: "Hand over retailer-damaged stock to suppliers for credit",
    href: "/sales/damage-handovers",
    icon: { ios: "arrow.uturn.left.circle.fill", android: "assignment_return", web: "assignment_return" },
    tone: "amber",
    testID: "damage-handovers-link",
  },
];

const directoryItems: NavItem[] = [
  {
    title: "Delivery drivers",
    description: "Manage drivers and active status for daily dispatches",
    href: "/sales/drivers",
    icon: { ios: "person.2.fill", android: "badge", web: "badge" },
    tone: "sky",
  },
  {
    title: "Selling areas & pricing",
    description: "Area-specific product selling prices for dispatch prefills",
    href: "/sales/areas",
    icon: { ios: "map.fill", android: "location_on", web: "location_on" },
    tone: "cobalt",
    testID: "areas-link",
  },
];

export default function SalesTabRoute() {
  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <AmbientBackdrop />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-8 pt-4 sm:px-6"
      >
        <ActionButton
          label="New driver dispatch"
          icon={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }}
          onPress={() => router.push("/sales/dispatches/new")}
          testID="sales-new-dispatch"
        />

        <GroupedNavCard title="Dispatches & returns" items={dispatchItems} />
        <GroupedNavCard title="Roster & area pricing" items={directoryItems} />
      </ScrollView>
    </View>
  );
}
