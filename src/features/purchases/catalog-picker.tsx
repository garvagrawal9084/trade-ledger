import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { FormField } from "@/components/ui/form-field";
import { StatePanel } from "@/components/ui/state-panel";
import type { MasterListApi, MasterRecord } from "@/features/master-data/api";
import { useMasterList } from "@/features/master-data/use-master-list";
import { tabularNums } from "@/theme/tokens";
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
  status?: "all" | "active" | "inactive";
  closeLabel?: string;
  details?: (record: T) => string;
  selectionError?: string | null;
};

export function CatalogPicker<T extends MasterRecord>({
  api, singular, plural, selectedIds, onSelect, onClose, onCreate, multiple, status = "active", closeLabel, details, selectionError,
}: Props<T>) {
  const list = useMasterList(api, status);
  const colors = usePalette();
  const results = list.state.kind === "ready" ? list.state.page : null;

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <FlatList
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-3 px-4 pb-6 pt-4"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        data={results?.data ?? []}
        keyExtractor={record => record.id}
        refreshing={list.refreshing && !!results}
        onRefresh={list.refresh}
        ListHeaderComponent={(
          <View className="gap-3 pb-1">
            <View
              className="rounded-2xl bg-panel p-1 dark:bg-panel-dark"
              style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
            >
              <FormField
                accessibilityLabel={`Search ${plural}`}
                value={list.search}
                onChangeText={list.setSearch}
                placeholder={`Find a ${singular}…`}
                autoCorrect={false}
                returnKeyType="search"
                leadingIcon={{ ios: "magnifyingglass", android: "search", web: "search" }}
                clearable
                onClear={() => list.setSearch("")}
                testID={`search-${plural}`}
              />
            </View>
            {list.refreshError ? (
              <View
                className="gap-2 rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
                style={{ borderCurve: "continuous" }}
              >
                <Text accessibilityRole="alert" className="text-xs text-danger dark:text-danger-dark">
                  Showing last loaded results. {list.refreshError}
                </Text>
                <ActionButton label="Try again" secondary compact onPress={list.refresh} />
              </View>
            ) : null}
            {selectionError ? (
              <Text accessibilityRole="alert" className="px-1 text-xs font-medium text-danger dark:text-danger-dark">
                {selectionError}
              </Text>
            ) : null}
            {multiple ? (
              <Text
                accessibilityLiveRegion="polite"
                className="px-1 text-xs font-semibold uppercase tracking-widest text-accent dark:text-accent-dark"
                style={tabularNums}
              >
                {selectedIds.length} selected
              </Text>
            ) : null}
          </View>
        )}
        renderItem={({ item }) => {
          const selected = selectedIds.includes(item.id);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}${selected ? ", selected" : ""}`}
              accessibilityState={{ selected, disabled: !!multiple && selected }}
              disabled={!!multiple && selected}
              onPress={() => onSelect(item)}
              testID={`select-${singular}-${item.id}`}
              className={`min-h-16 flex-row items-center gap-3 rounded-2xl border p-4 active:opacity-80 ${
                selected
                  ? "border-accentborder bg-accenttint dark:border-accentborder-dark dark:bg-accenttint-dark"
                  : "border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
              }`}
              style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
            >
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-base font-semibold text-ink dark:text-ink-dark">{item.name}</Text>
                {details ? (
                  <Text className="text-xs text-muted dark:text-muted-dark" style={tabularNums}>
                    {details(item)}
                  </Text>
                ) : null}
              </View>
              <SymbolView
                name={
                  selected
                    ? { ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" }
                    : { ios: "plus.circle", android: "add_circle_outline", web: "add_circle_outline" }
                }
                size={24}
                tintColor={selected ? colors.accent : colors.muted}
              />
            </Pressable>
          );
        }}
        ListEmptyComponent={
          list.state.kind === "loading" ? (
            <StatePanel kind="loading" title={`Loading ${plural}…`} />
          ) : list.state.kind === "error" ? (
            <StatePanel
              kind="error"
              title={`Unable to load ${plural}`}
              message={list.state.message}
              actionLabel="Try again"
              onAction={list.refresh}
            />
          ) : (
            <StatePanel
              title={list.search.trim() ? `No matching ${plural}` : status === "active" ? `No active ${plural}` : `No ${plural} yet`}
              message={list.search.trim() ? "Try a different search term." : `Add or activate a ${singular} to continue.`}
              actionLabel={list.search.trim() ? "Clear search" : onCreate ? `Add ${singular}` : undefined}
              onAction={list.search.trim() ? () => list.setSearch("") : onCreate}
            />
          )
        }
        ListFooterComponent={
          results && results.pagination.totalPages > 1 ? (
            <View className="flex-row items-center justify-between gap-3 pt-2">
              <ActionButton
                label="Previous"
                secondary
                compact
                disabled={list.page === 1 || list.refreshing}
                onPress={() => list.setPage(page => Math.max(1, page - 1))}
              />
              <Text className="text-xs font-semibold text-muted dark:text-muted-dark" style={tabularNums}>
                Page {list.page} of {results.pagination.totalPages}
              </Text>
              <ActionButton
                label="Next"
                secondary
                compact
                disabled={list.page >= results.pagination.totalPages || list.refreshing}
                onPress={() => list.setPage(page => page + 1)}
              />
            </View>
          ) : undefined
        }
      />

      <BottomActionBar>
        <ActionButton
          label={closeLabel ?? (multiple ? "Done" : "Back to invoice")}
          onPress={onClose}
          testID="close-catalog-picker"
        />
      </BottomActionBar>
    </View>
  );
}
