import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { FormField } from "@/components/ui/form-field";
import { StatePanel } from "@/components/ui/state-panel";
import type { MasterListApi, MasterRecord } from "@/features/master-data/api";
import { useMasterList } from "@/features/master-data/use-master-list";
import { usePalette } from "@/theme/use-palette";

type Props<T extends MasterRecord> = {
  api: MasterListApi<T>;
  singular: string;
  plural: string;
  selectedIds: readonly string[];
  onSelect: (record: T) => void;
  onClose: () => void;
  onCreate?: () => void;
  multiple?: boolean;
  details?: (record: T) => string;
  selectionError?: string | null;
};

export function CatalogPicker<T extends MasterRecord>({ api, singular, plural, selectedIds, onSelect, onClose, onCreate, multiple, details, selectionError }: Props<T>) {
  const list = useMasterList(api, "active");
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const results = list.state.kind === "ready" ? list.state.page : null;

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <FlatList
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-2 px-5 pt-5"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 12 }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        data={results?.data ?? []}
        keyExtractor={record => record.id}
        refreshing={list.refreshing && !!results}
        onRefresh={list.refresh}
        ListHeaderComponent={(
          <View className="gap-3 pb-3">
            <FormField label={`Search ${plural}`} value={list.search} onChangeText={list.setSearch}
              placeholder={`Find a ${singular}`} autoCorrect={false} returnKeyType="search" testID={`search-${plural}`} />
            {list.refreshError ? <View className="gap-2">
              <Text accessibilityRole="alert" className="text-sm text-muted dark:text-muted-dark">Showing last loaded results. {list.refreshError}</Text>
              <ActionButton label="Try again" secondary compact onPress={list.refresh} />
            </View> : null}
            {selectionError ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{selectionError}</Text> : null}
            {multiple ? <Text accessibilityLiveRegion="polite" className="text-sm font-semibold text-accent dark:text-accent-dark">
              {selectedIds.length} selected
            </Text> : null}
          </View>
        )}
        renderItem={({ item }) => {
          const selected = selectedIds.includes(item.id);
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}${selected ? ", selected" : ""}`}
              accessibilityState={{ selected, disabled: !!multiple && selected }} disabled={!!multiple && selected}
              onPress={() => onSelect(item)} testID={`select-${singular}-${item.id}`}
              className="min-h-16 flex-row items-center gap-3 rounded-xl border border-line bg-panel p-4 active:opacity-75 dark:border-line-dark dark:bg-panel-dark"
              style={{ borderCurve: "continuous" }}>
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-base font-semibold text-ink dark:text-ink-dark">{item.name}</Text>
                {details ? <Text className="text-sm text-muted dark:text-muted-dark">{details(item)}</Text> : null}
              </View>
              <SymbolView name={selected ? { ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" }
                : { ios: "plus.circle", android: "add_circle_outline", web: "add_circle_outline" }}
                size={24} tintColor={selected ? colors.accent : colors.muted} />
            </Pressable>
          );
        }}
        ListEmptyComponent={list.state.kind === "loading" ? <StatePanel kind="loading" title={`Loading ${plural}…`} />
          : list.state.kind === "error" ? <StatePanel kind="error" title={`Unable to load ${plural}`} message={list.state.message} actionLabel="Try again" onAction={list.refresh} />
          : <StatePanel title={list.search.trim() ? `No matching ${plural}` : `No active ${plural}`}
            message={list.search.trim() ? "Try a different search." : `Add or activate a ${singular} to continue.`}
            actionLabel={list.search.trim() ? "Clear search" : onCreate ? `Add ${singular}` : undefined}
            onAction={list.search.trim() ? () => list.setSearch("") : onCreate} />}
        ListFooterComponent={results && results.pagination.totalPages > 1 ? (
          <View className="flex-row items-center justify-between gap-2 py-4">
            <ActionButton label="Previous" secondary compact disabled={list.page === 1 || list.refreshing} onPress={() => list.setPage(page => Math.max(1, page - 1))} />
            <Text className="text-sm text-muted dark:text-muted-dark">{list.page} / {results.pagination.totalPages}</Text>
            <ActionButton label="Next" secondary compact disabled={list.page >= results.pagination.totalPages || list.refreshing} onPress={() => list.setPage(page => page + 1)} />
          </View>
        ) : undefined}
      />
      <View className="border-t border-line bg-panel px-5 pt-3 dark:border-line-dark dark:bg-panel-dark" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
        <ActionButton label={multiple ? "Done" : "Back to invoice"} onPress={onClose} testID="close-catalog-picker" />
      </View>
    </View>
  );
}
