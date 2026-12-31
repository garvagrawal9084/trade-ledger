import { Link, router, useFocusEffect, type Href } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useCallback, useState, useSyncExternalStore } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { GlassSurface } from "@/components/ui/glass-surface";
import { IconTile } from "@/components/ui/icon-tile";
import {
  formatBusinessHeaderSummary,
  loadPrintSettings,
  type PrintSettings,
} from "@/features/printing/print-settings";
import { currentBusinessDate, formatBusinessDate } from "@/features/purchases/business-date";
import { cacheStorage } from "@/services/cache-storage";
import { gradients, tabularNums, type GradientPreset } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

type NavItem = {
  title: string;
  description: string;
  href: Href;
  icon: SymbolViewProps["name"];
  tone: GradientPreset;
  testID?: string;
};

const quickActions: NavItem[] = [
  {
    title: "Purchase history",
    description: "Saved bills & PDFs",
    href: "/purchases/history",
    icon: { ios: "doc.text.fill", android: "receipt_long", web: "receipt_long" },
    tone: "cobalt",
  },
  {
    title: "Payments & receipts",
    description: "Settle supplier dues",
    href: "/purchases/payments",
    icon: { ios: "banknote.fill", android: "payments", web: "payments" },
    tone: "amber",
    testID: "payments-link",
  },
];

const coreModules: NavItem[] = [
  {
    title: "Driver dispatches",
    description: "Assign stock, record returns & finalize invoices",
    href: "/sales/dispatches",
    icon: { ios: "truck.box.fill", android: "local_shipping", web: "local_shipping" },
    tone: "sky",
    testID: "driver-dispatches-link",
  },
  {
    title: "Product catalog",
    description: "Prices, units & default company LESS",
    href: "/purchases/products",
    icon: { ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" },
    tone: "violet",
  },
];

const directories: NavItem[] = [
  {
    title: "Suppliers",
    description: "Companies & supplier pricing",
    href: "/purchases/suppliers",
    icon: { ios: "building.2.fill", android: "storefront", web: "storefront" },
    tone: "emerald",
  },
  {
    title: "Delivery drivers",
    description: "Dispatch roster & sales history",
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
    testID: "areas-link",
  },
];

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function GroupedNavRow({ item, isLast }: { item: NavItem; isLast: boolean }) {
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

export default function Index() {
  const colors = usePalette();
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const todayLabel = hydrated ? formatBusinessDate(currentBusinessDate()) : null;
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
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4 sm:px-6"
      >
        {/* Single dominant focal hero */}
        <View
          className="overflow-hidden rounded-3xl p-6"
          style={{
            borderCurve: "continuous",
            backgroundColor: gradients.emerald.fallback,
            backgroundImage: gradients.emerald.css,
            boxShadow: gradients.emerald.glow,
          }}
        >
          <View
            pointerEvents="none"
            className="absolute inset-0"
            style={{ backgroundImage: gradients.emerald.orb }}
          />

          <View className="gap-6">
            <View className="flex-row items-center justify-between gap-4">
              <View
                className="flex-row items-center gap-2 rounded-full px-2 py-1"
                style={{
                  backgroundColor: colors.glass.heroChipFill,
                  borderColor: colors.glass.heroChipBorder,
                  borderWidth: 1,
                }}
              >
                <SymbolView
                  name={{ ios: "calendar", android: "calendar_today", web: "calendar_today" }}
                  size={14}
                  tintColor={colors.heroink}
                />
                <Text className="text-meta font-semibold text-heroink" style={tabularNums}>
                  {todayLabel ?? "Daily ledger"}
                </Text>
              </View>
              <View
                className="h-10 w-10 items-center justify-center rounded-xl"
                style={{
                  borderCurve: "continuous",
                  backgroundColor: colors.glass.heroChipFill,
                  borderColor: colors.glass.heroChipBorder,
                  borderWidth: 1,
                }}
              >
                <SymbolView
                  name={{ ios: "book.closed.fill", android: "menu_book", web: "menu_book" }}
                  size={18}
                  tintColor={colors.heroink}
                />
              </View>
            </View>

            <View className="gap-1">
              <Text
                className="text-heading font-bold tracking-tight text-heroink"
                accessibilityRole="header"
              >
                Your daily ledger
              </Text>
              <Text className="text-body" style={{ color: "rgba(255, 255, 255, 0.88)" }}>
                Create supplier bills, settle dues, and manage daily driver sales in one place.
              </Text>
            </View>
          </View>
        </View>

        {/* Primary workflows */}
        <View className="gap-4">
          <View className="flex-row gap-4">
            {quickActions.map(card => (
              <Link key={card.title} href={card.href} asChild>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={card.title}
                  testID={card.testID}
                  className="flex-1"
                >
                  {({ pressed }) => (
                    <GlassSurface
                      borderRadius={24}
                      isInteractive
                      className="flex-1 border p-4"
                      style={{ boxShadow: colors.shadows.card }}
                    >
                      <View
                        className="flex-1 justify-between gap-4"
                        style={{ opacity: pressed ? 0.72 : 1 }}
                      >
                        <View className="flex-row items-center justify-between gap-2">
                          <IconTile icon={card.icon} tone={card.tone} size="md" />
                          <SymbolView
                            name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                            size={14}
                            tintColor={colors.muted}
                          />
                        </View>
                        <View className="gap-1">
                          <Text className="text-body font-bold text-ink dark:text-ink-dark">
                            {card.title}
                          </Text>
                          <Text className="text-meta text-muted dark:text-muted-dark">
                            {card.description}
                          </Text>
                        </View>
                      </View>
                    </GlassSurface>
                  )}
                </Pressable>
              </Link>
            ))}
          </View>

          <View
            className="overflow-hidden rounded-3xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
            style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
          >
            {coreModules.map((item, index) => (
              <GroupedNavRow
                key={item.title}
                item={item}
                isLast={index === coreModules.length - 1}
              />
            ))}
          </View>
        </View>

        {/* Directories */}
        <View className="gap-2">
          <Text
            className="px-1 text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
            accessibilityRole="header"
          >
            Directories
          </Text>
          <View
            className="overflow-hidden rounded-3xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
            style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
          >
            {directories.map((item, index) => (
              <GroupedNavRow
                key={item.title}
                item={item}
                isLast={index === directories.length - 1}
              />
            ))}
          </View>
        </View>

        {/* Settings */}
        <View className="gap-2">
          <Text
            className="px-1 text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
            accessibilityRole="header"
          >
            Settings
          </Text>
          <View
            className="overflow-hidden rounded-3xl border border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
            style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
          >
            <GroupedNavRow
              item={{
                title: "Business & invoice details",
                description: businessSummary,
                href: "/settings/business",
                icon: { ios: "gearshape.fill", android: "settings", web: "settings" },
                tone: "cobalt",
                testID: "business-settings-link",
              }}
              isLast
            />
          </View>
        </View>
      </ScrollView>

      {/* Thumb-zone primary action */}
      <BottomActionBar>
        <View className="flex-row gap-4">
          <ActionButton
            label="New purchase invoice"
            accessibilityLabel="New purchase invoice"
            icon={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }}
            onPress={() => router.push("/purchases/new")}
            testID="new-purchase-invoice"
            style={{ flex: 1 }}
          />
          <ActionButton
            label="Pay"
            accessibilityLabel="Record payment"
            warm
            icon={{ ios: "banknote.fill", android: "payments", web: "payments" }}
            onPress={() => router.push("/purchases/payments/new")}
            testID="quick-record-payment"
          />
        </View>
      </BottomActionBar>
    </View>
  );
}
