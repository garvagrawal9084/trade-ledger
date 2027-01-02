import { useState } from "react";
import { FlatList, Text, View } from "react-native";
import { FormField } from "@/components/ui/form-field";
import { StatePanel } from "@/components/ui/state-panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { SummaryRow } from "@/components/ui/summary-card";
import { useReport } from "@/features/reports/use-report";
import { tabularNums } from "@/theme/tokens";
import { getStock, stockUnitLabel, type StockRow } from "./stock-api";

function StockCard({ row }: { row: StockRow }) {
  const unit = stockUnitLabel(row.unit);
  const shortage = row.available.startsWith("-");
  return (
    <View className="gap-3 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark" style={{ borderCurve: "continuous" }}>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="flex-1 text-body font-bold text-ink dark:text-ink-dark">{row.productName}</Text>
        {!row.active ? <StatusBadge label="Inactive" /> : null}
        {shortage ? <StatusBadge label="Stock deficit" tone="danger" /> : row.available === "0" ? <StatusBadge label="Out of stock" tone="warning" /> : null}
      </View>
      <View className="gap-1">
        <Text className="text-meta text-muted dark:text-muted-dark">Available stock</Text>
        <Text selectable className={`text-heading font-bold ${shortage ? "text-danger dark:text-danger-dark" : "text-accent dark:text-accent-dark"}`} style={tabularNums}>
          {row.available} {unit}
        </Text>
      </View>
      <View className="gap-2 border-t border-line pt-3 dark:border-line-dark">
        <SummaryRow label="Purchased" value={`${row.purchased} ${unit}`} />
        <SummaryRow label="Purchase damage" value={`−${row.purchaseDamaged} ${unit}`} tone="muted" />
        <SummaryRow label="Dispatched" value={`−${row.dispatched} ${unit}`} />
        <SummaryRow label="Good returns" value={`+${row.returned} ${unit}`} />
      </View>
    </View>
  );
}

export function StockScreen() {
  const [search, setSearch] = useState("");
  const { data, loading, error, refresh } = useReport("stock", getStock);
  const rows = (data ?? []).filter(row => row.productName.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <FlatList
      className="flex-1 bg-canvas dark:bg-canvas-dark"
      contentContainerClassName="w-full max-w-2xl self-center gap-3 px-4 pb-8 pt-4 sm:px-6"
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      data={rows}
      keyExtractor={row => JSON.stringify([row.productId, row.unit])}
      refreshing={loading && !!data}
      onRefresh={refresh}
      ListHeaderComponent={(
        <View className="gap-3">
          <Text className="text-meta text-muted dark:text-muted-dark">Sellable stock across all recorded purchases and dispatches. Damaged bread is excluded.</Text>
          <FormField accessibilityLabel="Search stock" placeholder="Search bread & products…" value={search} onChangeText={setSearch}
            autoCorrect={false} returnKeyType="search" clearable onClear={() => setSearch("")}
            leadingIcon={{ ios: "magnifyingglass", android: "search", web: "search" }} />
          {error ? <StatePanel kind="error" title="Unable to refresh stock" message={data ? `Showing last loaded stock. ${error}` : error} actionLabel="Retry" onAction={refresh} /> : null}
        </View>
      )}
      renderItem={({ item }) => <StockCard row={item} />}
      ListEmptyComponent={loading && !data ? <StatePanel kind="loading" title="Loading stock…" /> : !error ? (
        <StatePanel title={search.trim() ? "No matching products" : "No products yet"} message={search.trim() ? "Try a different search term." : "Add products to begin tracking stock."} />
      ) : undefined}
    />
  );
}
