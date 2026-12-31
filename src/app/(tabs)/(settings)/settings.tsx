import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { GroupedNavCard, type NavItem } from "@/components/ui/grouped-nav-row";
import {
  formatBusinessHeaderSummary,
  loadPrintSettings,
  type PrintSettings,
} from "@/features/printing/print-settings";
import { cacheStorage } from "@/services/cache-storage";

const managementItems: NavItem[] = [
  {
    title: "Product catalog",
    description: "Prices, units, crate packaging & default company LESS",
    href: "/purchases/products",
    icon: { ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" },
    tone: "violet",
  },
  {
    title: "Suppliers",
    description: "Companies & supplier-specific product pricing",
    href: "/purchases/suppliers",
    icon: { ios: "building.2.fill", android: "storefront", web: "storefront" },
    tone: "emerald",
  },
  {
    title: "Delivery drivers",
    description: "Dispatch roster & active status",
    href: "/sales/drivers",
    icon: { ios: "person.2.fill", android: "badge", web: "badge" },
    tone: "sky",
  },
  {
    title: "Selling areas & pricing",
    description: "Area-specific product selling prices",
    href: "/sales/areas",
    icon: { ios: "map.fill", android: "location_on", web: "location_on" },
    tone: "cobalt",
    testID: "settings-areas-link",
  },
];

export default function SettingsTabRoute() {
  const [printSettings, setPrintSettings] = useState<PrintSettings | null>(null);

  useFocusEffect(
    useCallback(() => {
      setPrintSettings(loadPrintSettings(cacheStorage));
    }, []),
  );

  const hasSavedContact = Boolean(printSettings?.address || printSettings?.phone);
  const businessSummary = printSettings
    ? hasSavedContact
      ? formatBusinessHeaderSummary(printSettings)
      : `${printSettings.businessName} · Add address & phone`
    : "Name, address & phone for printed invoices";

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <AmbientBackdrop />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-8 pt-4 sm:px-6"
      >
        <GroupedNavCard
          title="Printing & business"
          items={[
            {
              title: "Business & invoice details",
              description: businessSummary,
              href: "/settings/business",
              icon: { ios: "gearshape.fill", android: "settings", web: "settings" },
              tone: "cobalt",
              testID: "business-settings-link",
            },
          ]}
        />
        <GroupedNavCard title="Master data" items={managementItems} />
      </ScrollView>
    </View>
  );
}
