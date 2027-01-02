import { router } from "expo-router";
import { ScrollView, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { GroupedNavCard, type NavItem } from "@/components/ui/grouped-nav-row";

const invoiceItems: NavItem[] = [
  {
    title: "Purchase report",
    description: "Daily purchase totals, supplier balances and printable report",
    href: "/reports/purchases",
    icon: { ios: "chart.bar.fill", android: "analytics", web: "analytics" },
    tone: "cobalt",
  },
  {
    title: "Purchase history",
    description: "View saved supplier bills, balances & printable PDFs",
    href: "/purchases/history",
    icon: { ios: "doc.text.fill", android: "receipt_long", web: "receipt_long" },
    tone: "cobalt",
    testID: "purchases-history-link",
  },
  {
    title: "Payments & receipts",
    description: "Record supplier payments and review payment receipts",
    href: "/purchases/payments",
    icon: { ios: "banknote.fill", android: "payments", web: "payments" },
    tone: "amber",
    testID: "payments-link",
  },
];

const catalogItems: NavItem[] = [
  {
    title: "Stock inventory",
    description: "Available bread, purchases, dispatches and good returns",
    href: "/reports/stock",
    icon: { ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" },
    tone: "emerald",
    testID: "stock-inventory-link",
  },
  {
    title: "Product catalog",
    description: "Reusable products, crate sizes, prices & default LESS",
    href: "/purchases/products",
    icon: { ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" },
    tone: "violet",
  },
  {
    title: "Suppliers",
    description: "Companies and supplier-specific product pricing",
    href: "/purchases/suppliers",
    icon: { ios: "building.2.fill", android: "storefront", web: "storefront" },
    tone: "emerald",
  },
];

export default function PurchasesTabRoute() {
  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <AmbientBackdrop />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-8 pt-4 sm:px-6"
      >
        <View className="flex-row gap-4">
          <ActionButton
            label="New purchase"
            accessibilityLabel="New purchase invoice"
            icon={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }}
            onPress={() => router.push("/purchases/new")}
            testID="purchases-new-invoice"
            style={{ flex: 1 }}
          />
          <ActionButton
            label="Record pay"
            accessibilityLabel="Record payment"
            warm
            icon={{ ios: "banknote.fill", android: "payments", web: "payments" }}
            onPress={() => router.push("/purchases/payments/new")}
            testID="purchases-new-payment"
          />
        </View>

        <GroupedNavCard title="Invoices & payments" items={invoiceItems} />
        <GroupedNavCard title="Catalog & suppliers" items={catalogItems} />
      </ScrollView>
    </View>
  );
}
