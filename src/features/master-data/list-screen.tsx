import { router, type Href } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { FormField } from "@/components/ui/form-field";
import { IconTile } from "@/components/ui/icon-tile";
import { StatePanel } from "@/components/ui/state-panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { tabularNums, tileGradients, type GradientPreset } from "@/theme/tokens";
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
  recordIcon?: SymbolViewProps["name"];
  tone?: GradientPreset;
};

export function MasterListScreen<T extends MasterRecord, Input>({
  api, singular, plural, createHref, editHref, details, recordIcon, tone = "emerald",
}: Props<T, Input>) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const list = useMasterList(api);
  const results = list.state.kind === "ready" ? list.state.page : null;
  const filtered = !!list.search.trim() || list.status !== "all";
  const count = results?.data.length ?? 0;

  return (
    <FlatList
      className="flex-1 bg-canvas dark:bg-canvas-dark"
      contentContainerClassName="w-full max-w-3xl self-center px-4 pt-4"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      data={results?.data ?? []}
      keyExtractor={record => record.id}
      refreshing={list.refreshing && !!results}
      onRefresh={list.refresh}
      ListHeaderComponent={(
        <View className="gap-4 pb-4">
          <View
            className="rounded-2xl bg-panel p-1 dark:bg-panel-dark"
            style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
          >
            <FormField
              accessibilityLabel={`Search ${plural}`}
              placeholder={`Search ${plural}…`}
              autoCorrect={false}
              returnKeyType="search"
              value={list.search}
              onChangeText={list.setSearch}
              leadingIcon={{ ios: "magnifyingglass", android: "search", web: "search" }}
              clearable
              onClear={() => list.setSearch("")}
              testID="search-records"
            />
          </View>

          <View
            className="flex-row gap-1 rounded-2xl bg-surface p-1 dark:bg-surface-dark"
            style={{ borderCurve: "continuous" }}
          >
            {filters.map(filter => {
              const selected = list.status === filter.value;
              return (
                <Pressable
                  key={filter.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => list.changeStatus(filter.value)}
                  testID={`filter-${filter.value}`}
                  className={`min-h-11 flex-1 items-center justify-center rounded-xl px-2 active:opacity-80 ${
                    selected ? "bg-panel dark:bg-panel-dark" : ""
                  }`}
                  style={selected ? { borderCurve: "continuous", boxShadow: colors.shadows.pill } : { borderCurve: "continuous" }}
                >
                  <Text
                    className={`text-sm font-semibold ${
                      selected ? "text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
                    }`}
                  >
                    {filter.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View className="flex-row flex-wrap items-center justify-between gap-3 px-1 pt-1">
            {results ? (
              <Text
                className="flex-shrink text-xs font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
                accessibilityLiveRegion="polite"
                style={tabularNums}
              >
                {results.pagination.total} {results.pagination.total === 1 ? singular : plural}
              </Text>
            ) : (
              <View className="flex-1" />
            )}
            <ActionButton
              label={`Add ${singular}`}
              onPress={() => router.push(createHref)}
              compact
              icon={{ ios: "plus", android: "add", web: "add" }}
              testID="add-record"
            />
          </View>

          {list.refreshError ? (
            <View
              className="gap-3 rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
              style={{ borderCurve: "continuous" }}
            >
              <Text accessibilityRole="alert" className="text-xs leading-4 text-danger dark:text-danger-dark">
                Showing last loaded results. {list.refreshError}
              </Text>
              <ActionButton label="Try again" secondary compact onPress={list.refresh} />
            </View>
          ) : null}
        </View>
      )}
      renderItem={({ item, index }) => {
        const isFirst = index === 0;
        const isLast = index === count - 1;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit ${item.name}, ${item.active ? "active" : "inactive"}`}
            onPress={() => router.push(editHref(item.id))}
            className={`min-h-20 flex-row items-center gap-3 border-x border-line bg-panel p-4 active:bg-surface dark:border-line-dark dark:bg-panel-dark dark:active:bg-surface-dark ${
              isFirst ? "rounded-t-2xl border-t" : ""
            } ${isLast ? "rounded-b-2xl border-b" : "border-b"}`}
            style={{ borderCurve: "continuous", boxShadow: isLast ? colors.shadows.card : undefined }}
          >
            {recordIcon ? (
              <IconTile icon={recordIcon} tone={tone} size="sm" />
            ) : (
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  borderCurve: "continuous",
                  backgroundColor: tileGradients[tone].fallback,
                  backgroundImage: tileGradients[tone].css,
                  boxShadow: tileGradients[tone].shadow,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  className="text-base font-bold text-heroink"
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                >
                  {Array.from(item.name.trim())[0]?.toLocaleUpperCase()}
                </Text>
              </View>
            )}
            <View className="min-w-0 flex-1 gap-1.5">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="flex-shrink text-base font-semibold text-ink dark:text-ink-dark">
                  {item.name}
                </Text>
                <StatusBadge
                  label={item.active ? "Active" : "Inactive"}
                  tone={item.active ? "accent" : "neutral"}
                  dot
                />
              </View>
              {details?.(item)}
            </View>
            <SymbolView
              name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
              tintColor={colors.muted}
              size={14}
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
            title={filtered ? `No matching ${plural}` : `No ${plural} yet`}
            message={filtered ? "Try another search or status filter." : `Add your first ${singular} to start managing your records.`}
            icon={recordIcon}
            tone={tone}
            actionLabel={filtered ? "Clear filters" : `Add ${singular}`}
            onAction={filtered ? list.resetFilters : () => router.push(createHref)}
          />
        )
      }
      ListFooterComponent={
        results && results.pagination.totalPages > 1 ? (
          <View className="mt-4 flex-row items-center justify-between gap-3">
            <ActionButton
              label="Previous"
              secondary
              compact
              disabled={list.page === 1 || list.refreshing}
              onPress={() => list.setPage(page => Math.max(1, page - 1))}
            />
            <Text className="flex-shrink text-center text-xs font-semibold text-muted dark:text-muted-dark" style={tabularNums}>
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
  );
}
