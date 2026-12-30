import { router, type Href } from "expo-router";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { StatePanel } from "@/components/ui/state-panel";
import { usePalette } from "@/theme/use-palette";
import type { MasterDataApi, MasterRecord, StatusFilter } from "./api";
import { useMasterList } from "./use-master-list";

const filters: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

type Props<T extends MasterRecord, Input> = {
  api: MasterDataApi<T, Input>;
  singular: string;
  plural: string;
  createHref: Href;
  editHref: (id: string) => Href;
  details?: (record: T) => ReactNode;
};

export function MasterListScreen<T extends MasterRecord, Input>({
  api, singular, plural, createHref, editHref, details,
}: Props<T, Input>) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const list = useMasterList(api);
  const results = list.state.kind === "ready" ? list.state.page : null;
  const filtered = !!list.search.trim() || list.status !== "all";

  return (
    <FlatList
      className="flex-1 bg-canvas dark:bg-canvas-dark"
      contentContainerClassName="w-full max-w-3xl self-center px-4 pt-4"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 8 }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      data={results?.data ?? []}
      keyExtractor={(record) => record.id}
      refreshing={list.refreshing && !!results}
      onRefresh={list.refresh}
      ListHeaderComponent={(
        <View className="gap-4 pb-5">
          <ActionButton label={`Add ${singular}`} onPress={() => router.push(createHref)} testID="add-record" />
          <View className="min-h-14 flex-row items-center gap-3 rounded-xl border border-line bg-panel px-4 dark:border-line-dark dark:bg-panel-dark">
            <SymbolView name={{ ios: "magnifyingglass", android: "search", web: "search" }} tintColor={colors.muted} size={20} />
            <TextInput
              className="min-h-14 flex-1 text-lg text-ink dark:text-ink-dark"
              accessibilityLabel={`Search ${plural}`}
              placeholder={`Search ${plural}`}
              placeholderTextColor={colors.muted}
              autoCorrect={false}
              returnKeyType="search"
              value={list.search}
              onChangeText={list.setSearch}
              testID="search-records"
            />
            {list.search ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => list.setSearch("")} className="min-h-14 min-w-14 items-center justify-center active:opacity-60">
              <SymbolView name={{ ios: "xmark.circle.fill", android: "cancel", web: "cancel" }} size={20} tintColor={colors.muted} />
            </Pressable> : null}
          </View>
          <View className="flex-row gap-2 rounded-xl bg-panel p-1 dark:bg-panel-dark">
            {filters.map(filter => {
              const selected = list.status === filter.value;
              return (
                <Pressable key={filter.value} accessibilityRole="button" accessibilityState={{ selected }}
                  onPress={() => list.changeStatus(filter.value)} testID={`filter-${filter.value}`}
                  className={`min-h-14 flex-1 items-center justify-center rounded-lg px-2 active:opacity-70 ${selected ? "bg-accentsoft dark:bg-accentsoft-dark" : ""}`}>
                  <Text className={`text-sm font-semibold ${selected ? "text-accent dark:text-accent-dark" : "text-muted dark:text-muted-dark"}`}>{filter.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {results ? <Text className="text-sm font-medium text-muted dark:text-muted-dark" accessibilityLiveRegion="polite">
            {results.pagination.total} {results.pagination.total === 1 ? singular : plural}
          </Text> : null}
        </View>
      )}
      renderItem={({ item, index }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Edit ${item.name}, ${item.active ? "active" : "inactive"}`}
          onPress={() => router.push(editHref(item.id))}
          className={`flex-row items-center gap-3 bg-panel px-4 py-4 active:opacity-75 dark:bg-panel-dark ${index === 0 ? "rounded-t-xl" : ""} ${index === (results?.data.length ?? 0) - 1 ? "rounded-b-xl" : "border-b border-line dark:border-line-dark"}`}
        >
          <View className="min-w-0 flex-1 gap-2">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="flex-shrink text-base font-semibold text-ink dark:text-ink-dark">{item.name}</Text>
              <View className={`rounded-full px-2.5 py-1 ${item.active ? "bg-accentsoft dark:bg-accentsoft-dark" : "bg-canvas dark:bg-canvas-dark"}`}>
                <Text className={`text-xs font-medium ${item.active ? "text-accent dark:text-accent-dark" : "text-muted dark:text-muted-dark"}`}>
                  {item.active ? "Active" : "Inactive"}
                </Text>
              </View>
            </View>
            {details?.(item)}
          </View>
          <SymbolView name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} tintColor={colors.muted} size={20} />
        </Pressable>
      )}
      ListEmptyComponent={list.state.kind === "loading" ? (
        <StatePanel kind="loading" title={`Loading ${plural}…`} />
      ) : list.state.kind === "error" ? (
        <StatePanel kind="error" title={`Unable to load ${plural}`} message={list.state.message} actionLabel="Try again" onAction={list.refresh} />
      ) : (
        <StatePanel title={filtered ? `No matching ${plural}` : `No ${plural} yet`}
          message={filtered ? "Try another search or status." : `Add your first ${singular} to start managing your records.`}
          actionLabel={filtered ? "Clear filters" : undefined} onAction={filtered ? list.resetFilters : undefined} />
      )}
      ListFooterComponent={results && results.pagination.totalPages > 1 ? (
        <View className="mt-5 flex-row items-center justify-between gap-2">
          <ActionButton label="Previous" secondary disabled={list.page === 1 || list.refreshing} onPress={() => list.setPage(page => Math.max(1, page - 1))} />
          <Text className="flex-shrink text-center text-sm text-muted dark:text-muted-dark">{list.page} / {results.pagination.totalPages}</Text>
          <ActionButton label="Next" secondary disabled={list.page >= results.pagination.totalPages || list.refreshing} onPress={() => list.setPage(page => page + 1)} />
        </View>
      ) : undefined}
    />
  );
}
