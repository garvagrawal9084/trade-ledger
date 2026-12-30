import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { StatePanel } from "@/components/ui/state-panel";
import { listPurchases } from "@/features/purchases/purchase-api";
import { errorMessage } from "@/services/api";
import { formatMoney } from "@/utils/money";

export default function PurchaseHistory() {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [response, setResponse] = useState<{ page: number; version: number; result: Awaited<ReturnType<typeof listPurchases>> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const result = response?.page === page && response.version === reload ? response.result : null;
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    listPurchases(page, controller.signal).then(value => { if (!controller.signal.aborted) { setResponse({ page, version: reload, result: value }); setError(null); } }).catch(failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); });
    return () => controller.abort();
  }, [page, reload]));
  return <FlatList className="flex-1 bg-canvas dark:bg-canvas-dark" contentContainerClassName="w-full max-w-2xl self-center gap-3 p-5" data={result?.data ?? []} keyExtractor={item => item.id}
    renderItem={({ item }) => <Link href={{ pathname: "/purchases/invoice/[id]", params: { id: item.id } }} asChild><Pressable className="gap-2 rounded-xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"><Text className="font-semibold text-ink dark:text-ink-dark">{item.invoiceNumber}</Text><Text className="text-sm text-muted dark:text-muted-dark">{item.supplierName} · {item.businessDate}</Text><Text className="font-semibold text-ink dark:text-ink-dark">{item.payableMinor === null ? "Draft" : formatMoney(item.payableMinor)}</Text></Pressable></Link>}
    ListEmptyComponent={error ? <StatePanel kind="error" title="Unable to load purchases" message={error} actionLabel="Try again" onAction={() => setReload(value => value + 1)} /> : result ? <StatePanel title="No purchases yet" /> : <StatePanel kind="loading" title="Loading purchases…" />}
    ListFooterComponent={result && result.totalPages > 1 ? <View className="flex-row justify-between gap-3"><ActionButton label="Previous" secondary disabled={page <= 1} onPress={() => setPage(value => value - 1)} /><ActionButton label="Next" secondary disabled={page >= result.totalPages} onPress={() => setPage(value => value + 1)} /></View> : undefined} />;
}
