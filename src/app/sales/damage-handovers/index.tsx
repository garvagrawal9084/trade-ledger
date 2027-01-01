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
import {
  listDamageHandovers,
  listPendingDamage,
  type DamageHandoverStatus,
} from "@/features/sales/damage-handover-api";
import { errorMessage, invalidateScreenReads } from "@/services/api";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";

const filters: { label: string; value: "all" | DamageHandoverStatus }[] = [
  { label: "All", value: "all" },
  { label: "Recorded", value: "recorded" },
  { label: "Cancelled", value: "cancelled" },
];

export default function DamageHandoversScreen() {
  const colors = usePalette();
  const [status, setStatus] = useState<"all" | DamageHandoverStatus>("all");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [response, setResponse] = useState<{
    status: "all" | DamageHandoverStatus;
    page: number;
    result: Awaited<ReturnType<typeof listDamageHandovers>>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const result =
    response?.status === status && response.page === page
      ? response.result
      : null;

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setError(null);
    setRefreshing(true);
    listDamageHandovers(page, { status }, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) {
          setResponse({ status, page, result: value });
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
  }, [page, status, reload]));

  // The optional pending badge must not delay the list or refetch on every page/filter change.
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    listPendingDamage(1, { limit: 1 }, controller.signal, true)
      .then(value => { if (!controller.signal.aborted) setPendingCount(value.total); })
      .catch(() => { if (!controller.signal.aborted) setPendingCount(null); });
    return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Refresh the badge on manual reload and focus.
  }, [reload]));

  function refresh() {
    invalidateScreenReads();
    setReload(value => value + 1);
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <FlatList
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-4 px-4 pb-6 pt-4 sm:px-6"
        contentInsetAdjustmentBehavior="automatic"
        data={result?.data ?? []}
        keyExtractor={item => item.id}
        refreshing={refreshing && !!result}
        onRefresh={refresh}
        ListHeaderComponent={(
          <View className="gap-4 pb-2">
            {pendingCount !== null && pendingCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/sales/damage-handovers/new")}
                className="flex-row items-center justify-between gap-4 rounded-2xl border border-warningborder bg-warningtint p-4 active:opacity-80 dark:border-warningborder-dark dark:bg-warningtint-dark"
                style={{ borderCurve: "continuous" }}
              >
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-body font-bold text-warning dark:text-warning-dark">
                    {pendingCount} pending damaged {pendingCount === 1 ? "line" : "lines"}
                  </Text>
                  <Text className="text-meta text-muted dark:text-muted-dark">
                    Returned from retailers and ready to hand over to suppliers for credit.
                  </Text>
                </View>
                <SymbolView
                  name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                  size={14}
                  tintColor={colors.warning}
                />
              </Pressable>
            ) : null}

            <View
              className="flex-row gap-1 rounded-2xl bg-surface p-1 dark:bg-surface-dark"
              style={{ borderCurve: "continuous" }}
            >
              {filters.map(filter => {
                const active = status === filter.value;
                return (
                  <Pressable
                    key={filter.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => { setStatus(filter.value); setPage(1); }}
                    className={`min-h-11 flex-1 items-center justify-center rounded-xl px-2 active:opacity-80 ${
                      active ? "bg-panel dark:bg-panel-dark" : ""
                    }`}
                    style={active ? { borderCurve: "continuous", boxShadow: colors.shadows.pill } : { borderCurve: "continuous" }}
                  >
                    <Text
                      className={`text-meta font-semibold ${
                        active ? "text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                      }`}
                    >
                      {filter.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {result && error ? (
              <View
                className="gap-4 rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
                style={{ borderCurve: "continuous" }}
              >
                <Text accessibilityRole="alert" className="text-meta text-danger dark:text-danger-dark">
                  Showing last loaded handovers. {error}
                </Text>
                <ActionButton label="Try again" secondary compact onPress={refresh} />
              </View>
            ) : null}
          </View>
        )}
        renderItem={({ item }) => {
          const cancelled = item.status === "cancelled";
          return (
            <Link href={{ pathname: "/sales/damage-handovers/[id]", params: { id: item.id } }} asChild>
              <Pressable
                accessibilityRole="link"
                className="gap-4 rounded-2xl border border-line bg-panel p-4 active:bg-surface dark:border-line-dark dark:bg-panel-dark dark:active:bg-surface-dark"
                style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
              >
                <View className="flex-row items-center gap-4">
                  <IconTile
                    icon={{
                      ios: cancelled ? "xmark.circle.fill" : "arrow.uturn.left.circle.fill",
                      android: cancelled ? "cancel" : "assignment_return",
                      web: cancelled ? "cancel" : "assignment_return",
                    }}
                    tone={cancelled ? "rose" : "amber"}
                    size="sm"
                  />
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body font-bold text-ink dark:text-ink-dark" numberOfLines={1}>
                      {item.handoverNumber}
                    </Text>
                    <Text className="text-meta text-muted dark:text-muted-dark" numberOfLines={1}>
                      {item.supplierName}
                    </Text>
                  </View>
                  <View className="items-end gap-1">
                    <Text
                      className={`text-body font-bold tracking-tight ${
                        cancelled
                          ? "text-muted line-through dark:text-muted-dark"
                          : "text-accent dark:text-accent-dark"
                      }`}
                      style={tabularNums}
                    >
                      {formatMoney(item.totalCreditMinor)}
                    </Text>
                    <StatusBadge
                      label={cancelled ? "Cancelled" : "Recorded"}
                      tone={cancelled ? "danger" : "accent"}
                      dot
                    />
                  </View>
                </View>

                <View className="flex-row items-center justify-between gap-2 border-t border-line pt-4 dark:border-line-dark">
                  <Text className="min-w-0 flex-1 text-meta text-muted dark:text-muted-dark" numberOfLines={1} style={tabularNums}>
                    {formatBusinessDate(item.businessDate)}
                    {` · ${item.itemCount} ${item.itemCount === 1 ? "line" : "lines"}`}
                    {item.reference ? ` · ${item.reference}` : ""}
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
              title="Unable to load damage handovers"
              message={error}
              actionLabel="Try again"
              onAction={refresh}
            />
          ) : result ? (
            <StatePanel
              title={status === "all" ? "No damage handovers yet" : `No ${status} handovers`}
              message="Hand over damaged bread returned by retailers to suppliers to receive credit for future purchases."
              icon={{ ios: "arrow.uturn.left.circle.fill", android: "assignment_return", web: "assignment_return" }}
              tone="amber"
              actionLabel={status === "all" ? "New damage handover" : "Show all handovers"}
              onAction={() => (status === "all" ? router.push("/sales/damage-handovers/new") : setStatus("all"))}
            />
          ) : (
            <StatePanel kind="loading" title="Loading damage handovers…" />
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
          label="New damage handover"
          icon={{ ios: "plus.circle.fill", android: "add_circle", web: "add_circle" }}
          onPress={() => router.push("/sales/damage-handovers/new")}
          testID="new-damage-handover"
        />
      </BottomActionBar>
    </View>
  );
}
