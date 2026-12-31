import { Link, router, useFocusEffect, type Href } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useCallback, useState, useSyncExternalStore } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { IconTile } from "@/components/ui/icon-tile";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  formatBusinessHeaderSummary,
  loadPrintSettings,
  type PrintSettings,
} from "@/features/printing/print-settings";
import { currentBusinessDate, formatBusinessDate } from "@/features/purchases/business-date";
import { cacheStorage } from "@/services/cache-storage";
import { gradients, tabularNums, type GradientPreset } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

type BentoAction = {
  title: string;
  description: string;
  tag: string;
  href: Href;
  icon: SymbolViewProps["name"];
  tone: GradientPreset;
  badgeTone: "cobalt" | "warning";
  testID?: string;
};

type DirectoryCard = {
  title: string;
  description: string;
  href: Href;
  icon: SymbolViewProps["name"];
  tone: GradientPreset;
};

const primaryBento: BentoAction[] = [
  {
    title: "Purchase history",
    description: "Saved bills & PDFs",
    tag: "Invoices",
    href: "/purchases/history",
    icon: { ios: "doc.text.fill", android: "receipt_long", web: "receipt_long" },
    tone: "cobalt",
    badgeTone: "cobalt",
  },
  {
    title: "Payments & receipts",
    description: "Settle supplier dues",
    tag: "Receipts",
    href: "/purchases/payments",
    icon: { ios: "banknote.fill", android: "payments", web: "payments" },
    tone: "amber",
    badgeTone: "warning",
    testID: "payments-link",
  },
];

const directories: DirectoryCard[] = [
  {
    title: "Suppliers",
    description: "Companies & pricing",
    href: "/purchases/suppliers",
    icon: { ios: "building.2.fill", android: "storefront", web: "storefront" },
    tone: "emerald",
  },
  {
    title: "Delivery drivers",
    description: "Dispatch & sales",
    href: "/sales/drivers",
    icon: { ios: "truck.box.fill", android: "local_shipping", web: "local_shipping" },
    tone: "sky",
  },
];

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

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
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4"
      >
        {/* Vibrant Emerald → Teal → Ocean hero card */}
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
            className="absolute -right-10 -top-12 h-44 w-44 rounded-full"
            style={{ backgroundColor: "rgba(255, 255, 255, 0.18)" }}
          />
          <View
            pointerEvents="none"
            className="absolute -bottom-14 -left-10 h-36 w-36 rounded-full"
            style={{ backgroundColor: "rgba(255, 255, 255, 0.12)" }}
          />
          {/* Subtle decorative chart motif */}
          <View
            pointerEvents="none"
            className="absolute bottom-4 right-5 flex-row items-end gap-1.5"
          >
            <View className="h-5 w-2 rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.18)" }} />
            <View className="h-8 w-2 rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.22)" }} />
            <View className="h-6 w-2 rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.18)" }} />
            <View className="h-11 w-2 rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.28)" }} />
          </View>

          <View className="gap-4">
            <View className="flex-row items-center justify-between gap-3">
              <View
                className="flex-row items-center gap-2 rounded-full px-3 py-1"
                style={{ backgroundColor: "rgba(255, 255, 255, 0.22)" }}
              >
                <SymbolView
                  name={{ ios: "calendar", android: "calendar_today", web: "calendar_today" }}
                  size={13}
                  tintColor={colors.heroink}
                />
                <Text className="text-xs font-bold text-heroink" style={tabularNums}>
                  {todayLabel ?? "Daily ledger"}
                </Text>
              </View>
              <View
                className="h-10 w-10 items-center justify-center rounded-xl"
                style={{ borderCurve: "continuous", backgroundColor: "rgba(255, 255, 255, 0.20)" }}
              >
                <SymbolView
                  name={{ ios: "book.closed.fill", android: "menu_book", web: "menu_book" }}
                  size={19}
                  tintColor={colors.heroink}
                />
              </View>
            </View>

            <View className="max-w-[82%] gap-1">
              <Text
                className="text-2xl font-bold tracking-tight text-heroink"
                accessibilityRole="header"
              >
                Your daily ledger
              </Text>
              <Text className="text-sm leading-5" style={{ color: "rgba(255, 255, 255, 0.88)" }}>
                Create supplier bills, track dues, and print clean receipts in seconds.
              </Text>
            </View>
          </View>
        </View>

        {/* Quick-access 2-column Bento grid */}
        <View className="flex-row gap-3">
          {primaryBento.map(card => {
            const chipBg =
              card.tone === "amber"
                ? "bg-warningtint dark:bg-warningtint-dark"
                : "bg-cobalttint dark:bg-cobalttint-dark";
            const arrowColor = card.tone === "amber" ? colors.warning : colors.cobalt;

            return (
              <Link key={card.title} href={card.href} asChild>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={card.title}
                  testID={card.testID}
                  className="flex-1 justify-between gap-4 rounded-3xl border border-line bg-panel p-4 active:opacity-85 dark:border-line-dark dark:bg-panel-dark"
                  style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
                >
                  <View className="flex-row items-start justify-between gap-2">
                    <IconTile icon={card.icon} tone={card.tone} size="md" />
                    <View className={`h-8 w-8 items-center justify-center rounded-full ${chipBg}`}>
                      <SymbolView
                        name={{ ios: "arrow.up.right", android: "arrow_forward", web: "arrow_forward" }}
                        size={14}
                        tintColor={arrowColor}
                      />
                    </View>
                  </View>

                  <View className="gap-2">
                    <View className="gap-0.5">
                      <Text className="text-base font-bold leading-5 text-ink dark:text-ink-dark">
                        {card.title}
                      </Text>
                      <Text className="text-xs leading-4 text-muted dark:text-muted-dark">
                        {card.description}
                      </Text>
                    </View>
                    <StatusBadge label={card.tag} tone={card.badgeTone} />
                  </View>
                </Pressable>
              </Link>
            );
          })}
        </View>

        {/* Electric Violet → Magenta featured Product Catalog card */}
        <Link href="/purchases/products" asChild>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Product catalog"
            className="overflow-hidden rounded-3xl p-5 active:opacity-90"
            style={{
              borderCurve: "continuous",
              backgroundColor: gradients.violet.fallback,
              backgroundImage: gradients.violet.css,
              boxShadow: gradients.violet.glow,
            }}
          >
            <View
              pointerEvents="none"
              className="absolute -right-8 -top-10 h-32 w-32 rounded-full"
              style={{ backgroundColor: "rgba(255, 255, 255, 0.18)" }}
            />
            <View className="flex-row items-center gap-4">
              <View
                className="h-14 w-14 items-center justify-center rounded-2xl"
                style={{ borderCurve: "continuous", backgroundColor: "rgba(255, 255, 255, 0.22)" }}
              >
                <SymbolView
                  name={{ ios: "shippingbox.fill", android: "inventory_2", web: "inventory_2" }}
                  size={28}
                  tintColor={colors.heroink}
                />
              </View>
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-lg font-bold tracking-tight text-heroink">
                  Product catalog
                </Text>
                <Text className="text-xs leading-4" style={{ color: "rgba(255, 255, 255, 0.88)" }}>
                  Prices, units &amp; default company LESS
                </Text>
              </View>
              <View
                className="h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: "#FFFFFF" }}
              >
                <SymbolView
                  name={{ ios: "arrow.right", android: "arrow_forward", web: "arrow_forward" }}
                  size={18}
                  tintColor="#7C3AED"
                />
              </View>
            </View>
          </Pressable>
        </Link>

        {/* Sky → Cobalt Driver dispatch & sales card */}
        <Link href="/sales/dispatches" asChild>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Driver dispatches and invoices"
            testID="driver-dispatches-link"
            className="overflow-hidden rounded-3xl p-5 active:opacity-90"
            style={{
              borderCurve: "continuous",
              backgroundColor: gradients.sky.fallback,
              backgroundImage: gradients.sky.css,
              boxShadow: gradients.sky.glow,
            }}
          >
            <View
              pointerEvents="none"
              className="absolute -right-8 -top-10 h-32 w-32 rounded-full"
              style={{ backgroundColor: "rgba(255, 255, 255, 0.18)" }}
            />
            <View className="flex-row items-center gap-4">
              <View
                className="h-14 w-14 items-center justify-center rounded-2xl"
                style={{ borderCurve: "continuous", backgroundColor: "rgba(255, 255, 255, 0.22)" }}
              >
                <SymbolView
                  name={{ ios: "truck.box.fill", android: "local_shipping", web: "local_shipping" }}
                  size={28}
                  tintColor={colors.heroink}
                />
              </View>
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-lg font-bold tracking-tight text-heroink">
                  Driver dispatches
                </Text>
                <Text className="text-xs leading-4" style={{ color: "rgba(255, 255, 255, 0.88)" }}>
                  Assign bread, record returns &amp; final invoices
                </Text>
              </View>
              <View
                className="h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: "#FFFFFF" }}
              >
                <SymbolView
                  name={{ ios: "arrow.right", android: "arrow_forward", web: "arrow_forward" }}
                  size={18}
                  tintColor="#0284C7"
                />
              </View>
            </View>
          </Pressable>
        </Link>

        {/* Directories 2-column Bento row */}
        <View className="gap-3">
          <Text
            className="px-1 text-xs font-bold uppercase tracking-widest text-muted dark:text-muted-dark"
            accessibilityRole="header"
          >
            Directories
          </Text>
          <View className="flex-row gap-3">
            {directories.map(directory => (
              <Link key={directory.title} href={directory.href} asChild>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={directory.title}
                  className="flex-1 gap-4 rounded-3xl border border-line bg-panel p-4 active:opacity-85 dark:border-line-dark dark:bg-panel-dark"
                  style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
                >
                  <View className="flex-row items-center justify-between">
                    <IconTile icon={directory.icon} tone={directory.tone} size="sm" />
                    <SymbolView
                      name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                      size={14}
                      tintColor={colors.muted}
                    />
                  </View>
                  <View className="gap-0.5">
                    <Text className="text-base font-bold text-ink dark:text-ink-dark">
                      {directory.title}
                    </Text>
                    <Text className="text-xs leading-4 text-muted dark:text-muted-dark">
                      {directory.description}
                    </Text>
                  </View>
                </Pressable>
              </Link>
            ))}
          </View>
        </View>

        {/* Invoice & Business Settings */}
        <View className="gap-3">
          <Text
            className="px-1 text-xs font-bold uppercase tracking-widest text-muted dark:text-muted-dark"
            accessibilityRole="header"
          >
            Settings
          </Text>
          <Link href="/settings/business" asChild>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Business and invoice details"
              testID="business-settings-link"
              className="flex-row items-center gap-3 rounded-3xl border border-line bg-panel p-4 active:opacity-85 dark:border-line-dark dark:bg-panel-dark"
              style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
            >
              <IconTile
                icon={{ ios: "gearshape.fill", android: "settings", web: "settings" }}
                tone="cobalt"
                size="sm"
              />
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-base font-bold text-ink dark:text-ink-dark">
                  Business &amp; invoice details
                </Text>
                <Text className="text-xs leading-4 text-muted dark:text-muted-dark" numberOfLines={2}>
                  {businessSummary}
                </Text>
              </View>
              <SymbolView
                name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                size={14}
                tintColor={colors.muted}
              />
            </Pressable>
          </Link>
        </View>
      </ScrollView>

      {/* Thumb-zone primary action */}
      <BottomActionBar>
        <View className="flex-row gap-3">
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
