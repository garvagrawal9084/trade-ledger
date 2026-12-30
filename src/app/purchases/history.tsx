import { Link, useFocusEffect } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { StatePanel } from "@/components/ui/state-panel";
import { formatBusinessDate } from "@/features/purchases/business-date";
import { listPurchases } from "@/features/purchases/purchase-api";
import { errorMessage } from "@/services/api";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";

const tabular = { fontVariant: ["tabular-nums"] as ("tabular-nums")[] };

export default function PurchaseHistory() {
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [response, setResponse] = useState<{ page: number; version: number; result: Awaited<ReturnType<typeof listPurchases>> } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = response?.result ?? null;

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setRefreshing(true);
    listPurchases(page, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) {
          setResponse({ page, version: reload, result: value });
          setError(null);
        }
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      })
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });
    return () => controller.abort();
  }, [page, reload]));

  return (
    <FlatList
      className="flex-1 bg-canvas dark:bg-canvas-dark"
      contentContainerClassName="w-full max-w-2xl self-center gap-3 px-5 pt-4"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 12 }}
      contentInsetAdjustmentBehavior="automatic"
      data={result?.data ?? []}
      keyExtractor={item => item.id}
      refreshing={refreshing && !!result}
      onRefresh={() => setReload(value => value + 1)}
      ListHeaderComponent={result && error ? (
        <View className="gap-2 pb-1">
          <Text accessibilityRole="alert" className="text-sm text-muted dark:text-muted-dark">Showing last loaded purchases. {error}</Text>
          <ActionButton label="Try again" secondary compact onPress={() => setReload(value => value + 1)} />
        </View>
      ) : undefined}
      renderItem={({ item }) => {
        const displayNumber = item.supplierInvoiceNumber ?? item.invoiceNumber;
        return (
          <Link href={{ pathname: "/purchases/invoice/[id]", params: { id: item.id } }} asChild>
            <Pressable
              accessibilityRole="link"
              className="gap-2 rounded-2xl border border-line bg-panel p-4 active:opacity-75 dark:border-line-dark dark:bg-panel-dark"
              style={{ borderCurve: "continuous" }}
            >
              <View className="flex-row items-center justify-between gap-3">
                <Text className="min-w-0 flex-1 text-base font-bold text-ink dark:text-ink-dark" numberOfLines={1}>
                  {displayNumber}
                </Text>
                <Text
                  className="text-base font-bold text-accent dark:text-accent-dark"
                  style={tabular}
                >
                  {item.payableMinor === null ? "Draft" : formatMoney(item.payableMinor)}
                </Text>
              </View>
              <Text className="text-sm text-ink dark:text-ink-dark" numberOfLines={1}>
                {item.supplierName}
              </Text>
              <View className="flex-row items-center justify-between gap-2 pt-1">
                <Text className="min-w-0 flex-1 text-xs text-muted dark:text-muted-dark" numberOfLines={1}>
                  {formatBusinessDate(item.businessDate)}
                  {item.supplierInvoiceNumber ? ` · ${item.invoiceNumber}` : ""}
                  {` · ${item.supplierCount} ${item.supplierCount === 1 ? "supplier" : "suppliers"}`}
                </Text>
                <SymbolView
                  name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                  size={16}
                  tintColor={colors.muted}
                />
              </View>
            </Pressable>
          </Link>
        );
      }}
      ListEmptyComponent={
        error ? (
          <StatePanel kind="error" title="Unable to load purchases" message={error} actionLabel="Try again" onAction={() => setReload(value => value + 1)} />
        ) : result ? (
          <StatePanel title="No purchases yet" message="Create a purchase invoice to see it here." />
        ) : (
          <StatePanel kind="loading" title="Loading purchases…" />
        )
      }
      ListFooterComponent={
        result && result.totalPages > 1 ? (
          <View className="flex-row justify-between gap-3 pt-2">
            <ActionButton label="Previous" secondary compact disabled={page <= 1 || refreshing} onPress={() => setPage(value => value - 1)} />
            <ActionButton label="Next" secondary compact disabled={page >= result.totalPages || refreshing} onPress={() => setPage(value => value + 1)} />
          </View>
        ) : undefined
      }
    />
  );
}
