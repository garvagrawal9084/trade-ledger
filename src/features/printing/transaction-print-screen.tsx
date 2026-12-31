import { Stack, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { StatePanel } from "@/components/ui/state-panel";
import { getPayment } from "@/features/payments/payment-api";
import { ReportTable } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { getDriverSale } from "@/features/sales/driver-sale-api";
import { cacheStorage } from "@/services/cache-storage";
import { usePalette } from "@/theme/use-palette";
import { buildA4DocumentHtml } from "./a4-document-html";
import { A4PrintActions } from "./a4-print-actions";
import { formatPrintFilename } from "./purchase-invoice-html";
import { loadPrintSettings } from "./print-settings";
import { driverSaleDocument, paymentReceiptDocument } from "./transaction-documents";

export function TransactionPrintScreen({ id, kind }: { id: string; kind: "payment" | "dispatch" }) {
  const colors = usePalette();
  const [settings, setSettings] = useState(() => loadPrintSettings(cacheStorage));
  const load = useCallback(async (signal: AbortSignal) => {
    if (kind === "payment") return paymentReceiptDocument(await getPayment(id, signal));
    return driverSaleDocument(await getDriverSale(id, signal));
  }, [id, kind]);
  const { data: document, loading, error, refresh } = useReport(`${kind}:${id}`, load);
  useFocusEffect(useCallback(() => {
    setSettings(loadPrintSettings(cacheStorage));
  }, []));

  if (!document) {
    return (
      <StatePanel
        kind={error ? "error" : "loading"}
        title={error ? "Unable to load document" : "Preparing document preview…"}
        message={error}
        actionLabel={error ? "Try again" : undefined}
        onAction={refresh}
      />
    );
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <Stack.Screen options={{ title: `Print · ${document.reference}` }} />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="w-full max-w-3xl self-center gap-4 px-4 pb-6 pt-4 sm:px-6"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.accent} />}
      >
        {error ? <StatePanel kind="error" title="Unable to refresh document" message={error} actionLabel="Retry" onAction={refresh} /> : null}
        <View className="gap-2 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark">
          <Text className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark">
            A4 {document.orientation === "landscape" ? "landscape " : ""}document preview
          </Text>
          <Text className="text-heading font-bold text-ink dark:text-ink-dark">{settings.businessName}</Text>
          {settings.address ? <Text className="text-meta text-muted dark:text-muted-dark">{settings.address}</Text> : null}
          {settings.phone ? <Text className="text-meta text-muted dark:text-muted-dark">{settings.phone}</Text> : null}
          <Text className="text-heading font-bold text-ink dark:text-ink-dark">{document.title}</Text>
          <Text className="text-body font-semibold text-ink dark:text-ink-dark">{document.reference}</Text>
          <Text className="text-meta text-muted dark:text-muted-dark">{document.date} · {document.currency}</Text>
          {document.details?.map(detail => (
            <Text key={detail.label} className="text-body text-ink dark:text-ink-dark">
              <Text className="font-semibold">{detail.label} </Text>{detail.value}
            </Text>
          ))}
          {document.notice ? <Text className="text-body font-semibold text-ink dark:text-ink-dark">{document.notice}</Text> : null}
          {document.notes?.map((note, index) => <Text key={index} className="text-body text-ink dark:text-ink-dark">{note}</Text>)}
        </View>
        {document.tables.map(table => <ReportTable key={table.title} table={table} />)}
      </ScrollView>
      <BottomActionBar maxWidthClass="max-w-3xl">
        <A4PrintActions
          buildHtml={() => buildA4DocumentHtml(document, settings)}
          fileName={formatPrintFilename(document.reference ?? id, "a4")}
          disabled={loading || !!error}
          orientation={document.orientation}
        />
      </BottomActionBar>
    </View>
  );
}
