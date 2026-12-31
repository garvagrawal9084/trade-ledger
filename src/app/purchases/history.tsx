import { Link, router, useFocusEffect } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { IconTile } from "@/components/ui/icon-tile";
import { StatePanel } from "@/components/ui/state-panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatBusinessDate } from "@/features/purchases/business-date";
import { listPurchases } from "@/features/purchases/purchase-api";
import { errorMessage } from "@/services/api";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";

export default function PurchaseHistory() {
  const colors = usePalette();
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [response, setResponse] = useState<{
    page: number;
    result: Awaited<ReturnType<typeof listPurchases>>;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = response?.page === page ? response.result : null;

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setError(null);
    setRefreshing(true);
    listPurchases(page, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) {
          setResponse({ page, result: value });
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
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Manual refresh restarts the focused request.
  }, [page, reload]));

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <FlatList
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-4 px-4 pb-6 pt-4 sm:px-6"
        contentInsetAdjustmentBehavior="automatic"
        data={result?.data ?? []}
        keyExtractor={item => item.id}
        refreshing={refreshing && !!result}
        onRefresh={() => setReload(value => value + 1)}
        ListHeaderComponent={result && error ? (
          <View
            className="gap-4 rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text accessibilityRole="alert" className="text-meta text-danger dark:text-danger-dark">
              Showing last loaded purchases. {error}
            </Text>
            <ActionButton label="Try again" secondary compact onPress={() => setReload(value => value + 1)} />
          </View>
        ) : undefined}
        renderItem={({ item }) => {
          const displayNumber = item.supplierInvoiceNumber ?? item.invoiceNumber;
          const isDraft = item.payableMinor === null;
          const isPaid = !isDraft && item.outstandingMinor === 0;
          const isPartial = !isDraft && item.outstandingMinor !== null && item.outstandingMinor > 0 && item.paidMinor > 0;

          return (
            <Link href={{ pathname: "/purchases/invoice/[id]", params: { id: item.id } }} asChild>
              <Pressable
                accessibilityRole="link"
                className="gap-4 rounded-2xl border border-line bg-panel p-4 active:bg-surface dark:border-line-dark dark:bg-panel-dark dark:active:bg-surface-dark"
                style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
              >
                <View className="flex-row items-center gap-4">
                  <IconTile
                    icon={{ ios: "doc.text.fill", android: "receipt_long", web: "receipt_long" }}
                    tone={isPaid ? "emerald" : isDraft ? "sky" : "cobalt"}
                    size="sm"
                  />
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body font-bold text-ink dark:text-ink-dark" numberOfLines={1}>
                      {displayNumber}
                    </Text>
                    <Text className="text-meta text-muted dark:text-muted-dark" numberOfLines={1}>
                      {item.supplierName}
                    </Text>
                  </View>
                  <View className="items-end gap-1">
                    <Text
                      className={`text-body font-bold tracking-tight ${
                        isDraft ? "text-muted dark:text-muted-dark" : "text-ink dark:text-ink-dark"
                      }`}
                      style={tabularNums}
                    >
                      {isDraft ? "Draft" : formatMoney(item.payableMinor!)}
                    </Text>
                    {!isDraft && item.outstandingMinor !== null ? (
                      <StatusBadge
                        label={
                          isPaid
                            ? "Paid"
                            : isPartial
                              ? `Due ${formatMoney(item.outstandingMinor)}`
                              : "Unpaid"
                        }
                        tone={isPaid ? "accent" : "warning"}
                        dot
                        tabular
                      />
                    ) : isDraft ? (
                      <StatusBadge label="Draft" tone="cobalt" />
                    ) : null}
                  </View>
                </View>

                <View className="flex-row items-center justify-between gap-2 border-t border-line pt-4 dark:border-line-dark">
                  <Text className="min-w-0 flex-1 text-meta text-muted dark:text-muted-dark" numberOfLines={1} style={tabularNums}>
                    {formatBusinessDate(item.businessDate)}
                    {item.supplierInvoiceNumber ? ` · ${item.invoiceNumber}` : ""}
                    {` · ${item.supplierCount} ${item.supplierCount === 1 ? "supplier" : "suppliers"}`}
                  </Text>
                  <SymbolView
                    name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                    size={14}
                    tintColor={colors.muted}
                  />
                </View>
              </Pressable>
            </Link>
          );
        }}
        ListEmptyComponent={
          !result && error ? (
            <StatePanel
              kind="error"
              title="Unable to load purchases"
              message={error}
              actionLabel="Try again"
              onAction={() => setReload(value => value + 1)}
            />
          ) : result ? (
            <StatePanel
              title="No purchases yet"
              message="Create your first purchase invoice to track supplier bills and payment balances."
              icon={{ ios: "doc.text.fill", android: "receipt_long", web: "receipt_long" }}
              tone="cobalt"
              actionLabel="New purchase invoice"
              onAction={() => router.push("/purchases/new")}
            />
          ) : (
            <StatePanel kind="loading" title="Loading purchases…" />
          )
        }
        ListFooterComponent={
          result && result.totalPages > 1 ? (
            <View className="flex-row items-center justify-between gap-4 pt-2">
              <ActionButton
                label="Previous"
                secondary
                compact
                disabled={page <= 1 || refreshing}
                onPress={() => setPage(value => value - 1)}
              />
              <Text className="text-meta font-semibold text-muted dark:text-muted-dark" style={tabularNums}>
                Page {page} of {result.totalPages}
              </Text>
              <ActionButton
                label="Next"
                secondary
                compact
                disabled={page >= result.totalPages || refreshing}
                onPress={() => setPage(value => value + 1)}
              />
            </View>
          ) : undefined
        }
      />

      <BottomActionBar>
        <ActionButton
          label="New purchase invoice"
          icon={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }}
          onPress={() => router.push("/purchases/new")}
        />
      </BottomActionBar>
    </View>
  );
}
