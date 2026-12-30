import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { FormSection } from "@/components/ui/form-section";
import { StatePanel } from "@/components/ui/state-panel";
import { getPurchase } from "@/features/purchases/purchase-api";
import { errorMessage } from "@/services/api";
import { formatMoney } from "@/utils/money";

export default function SavedPurchase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [result, setResult] = useState<Awaited<ReturnType<typeof getPurchase>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getPurchase(id, controller.signal).then(value => { if (!controller.signal.aborted) { setResult(value); setError(null); } }).catch(failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); });
    return () => controller.abort();
  }, [id, reload]);
  if (!result) return <StatePanel kind={error ? "error" : "loading"} title={error ? "Unable to load invoice" : "Loading invoice…"} message={error ?? undefined} actionLabel={error ? "Try again" : undefined} onAction={() => setReload(value => value + 1)} />;
  return <ScrollView className="flex-1 bg-canvas dark:bg-canvas-dark" contentContainerClassName="w-full max-w-2xl self-center gap-5 p-5" contentInsetAdjustmentBehavior="automatic">
    <FormSection title={result.invoiceNumber}><Text className="text-base font-semibold text-ink dark:text-ink-dark">{result.supplierName} · {result.businessDate}</Text><Text className="text-sm text-muted dark:text-muted-dark">{result.status}</Text>{result.items.map(item => <View key={item.productId} className="gap-1 border-t border-line pt-3 dark:border-line-dark"><Text className="font-semibold text-ink dark:text-ink-dark">{item.productName}</Text><Text className="text-sm text-muted dark:text-muted-dark">{item.quantity} × {formatMoney(item.unitPriceMinor)} · damage {item.damagedQuantity}</Text><Text className="text-sm text-muted dark:text-muted-dark">Damage credit {formatMoney(item.damageCreditMinor)}</Text>{item.totalAmountMinor !== null ? <Text className="font-semibold text-ink dark:text-ink-dark">{formatMoney(item.totalAmountMinor)}</Text> : null}</View>)}</FormSection>
    <FormSection title="Summary">{result.netTotalMinor !== null ? <Text className="text-base text-ink dark:text-ink-dark">Invoice total {formatMoney(result.netTotalMinor)}</Text> : null}<Text className="text-base text-ink dark:text-ink-dark">Credit applied {formatMoney(result.creditAppliedMinor)}</Text><Text className="text-base text-ink dark:text-ink-dark">Damage credit earned {formatMoney(result.creditEarnedMinor)}</Text>{result.payableMinor !== null ? <Text className="text-lg font-bold text-accent dark:text-accent-dark">Amount payable {formatMoney(result.payableMinor)}</Text> : null}</FormSection>
  </ScrollView>;
}
