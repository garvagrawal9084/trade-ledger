import { Stack, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { StatePanel } from "@/components/ui/state-panel";
import { formatBusinessDate } from "@/features/purchases/business-date";
import { getPurchase, type PurchaseDetail } from "@/features/purchases/purchase-api";
import { errorMessage, invalidateScreenReads } from "@/services/api";
import { cacheStorage } from "@/services/cache-storage";
import { usePalette } from "@/theme/use-palette";
import { formatMoney } from "@/utils/money";
import { InvoicePaperPreview } from "./invoice-paper-preview";
import { getPaperSize, getPrintPageMetrics, paperSizes, type PaperSizeId } from "./paper-sizes";
import { downloadInvoicePdf, printInvoiceDocument } from "./print-actions";
import {
  formatBusinessHeaderSummary,
  loadPrintSettings,
  trySavePrintSettings,
  type PrintSettings,
} from "./print-settings";
import { PrintSettingsSheet, type PrintSettingsSaveOutcome } from "./print-settings-sheet";
import {
  buildPurchaseInvoiceHtml,
  formatPrintFilename,
  getDamagedSuppliers,
  getPurchasePrintHints,
  purchasePrintDocumentLabels,
  type PurchasePrintDocument,
} from "./purchase-invoice-html";

type Props = { invoiceId: string };
type Notice = { kind: "success" | "error"; message: string };

const printIcon = { ios: "printer", android: "print", web: "print" } as const;
const downloadIcon = { ios: "square.and.arrow.up", android: "download", web: "download" } as const;
const settingsIcon = { ios: "gearshape", android: "settings", web: "settings" } as const;
const documentOptions = ["both", "purchase", "damage"] as const;

export function PurchasePrintScreen({ invoiceId }: Props) {
  const colors = usePalette();
  const [invoice, setInvoice] = useState<PurchaseDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [initialSettings] = useState<PrintSettings>(() => loadPrintSettings(cacheStorage));
  const [settings, setSettings] = useState<PrintSettings>(initialSettings);
  const [paperSizeId, setPaperSizeId] = useState<PaperSizeId>(initialSettings.defaultPaperSize);
  const [selectedDocument, setSelectedDocument] = useState<PurchasePrintDocument>("both");
  const previousDefaultSizeRef = useRef<PaperSizeId>(initialSettings.defaultPaperSize);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSession, setSettingsSession] = useState(0);
  const [busyAction, setBusyAction] = useState<"print" | "pdf" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const actionLock = useRef(false);

  useFocusEffect(
    useCallback(() => {
      const latest = loadPrintSettings(cacheStorage);
      setSettings(latest);
      if (latest.defaultPaperSize !== previousDefaultSizeRef.current) {
        previousDefaultSizeRef.current = latest.defaultPaperSize;
        setPaperSizeId(latest.defaultPaperSize);
      }
    }, []),
  );

  const load = useCallback(() => {
    invalidateScreenReads();
    setLoadError(null);
    setReload(value => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getPurchase(invoiceId, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) {
          setInvoice(value);
          setLoadError(null);
        }
      })
      .catch(failure => {
        if (!controller.signal.aborted) {
          setLoadError(errorMessage(failure));
        }
      });
    return () => controller.abort();
  }, [invoiceId, reload]);

  const preset = useMemo(() => getPaperSize(paperSizeId), [paperSizeId]);
  const hasDamage = useMemo(() => !!invoice && getDamagedSuppliers(invoice).length > 0, [invoice]);
  const document = hasDamage ? selectedDocument : "purchase";
  const hints = useMemo(
    () => (invoice ? getPurchasePrintHints(invoice, settings, document) : null),
    [invoice, settings, document],
  );
  const html = useMemo(() => {
    if (!invoice || !hints) return "";
    const metrics = getPrintPageMetrics(preset, hints);
    return buildPurchaseInvoiceHtml(invoice, settings, preset, {
      formatMoney,
      formatBusinessDate,
      pageHeightMm: metrics.heightMm,
    }, document);
  }, [invoice, settings, preset, hints, document]);

  function openSettings() {
    setSettingsSession(value => value + 1);
    setSettingsOpen(true);
  }

  function handleSaveSettings(next: PrintSettings): PrintSettingsSaveOutcome {
    const result = trySavePrintSettings(next, cacheStorage);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    previousDefaultSizeRef.current = result.settings.defaultPaperSize;
    setSettings(result.settings);
    setPaperSizeId(result.settings.defaultPaperSize);
    setNotice({ kind: "success", message: "Business header and default print size saved on this device." });
    return { ok: true };
  }

  async function handlePrint() {
    if (!invoice || !hints || actionLock.current) return;
    actionLock.current = true;
    setBusyAction("print");
    setNotice(null);
    try {
      const result = await printInvoiceDocument(html, preset, hints);
      if (result.status === "cancelled") {
        setNotice({ kind: "success", message: "Printing cancelled. The saved invoice was not changed." });
      } else if (result.status === "print-dialog") {
        setNotice({ kind: "success", message: `Opened print dialog formatted for ${preset.label}.` });
      } else {
        setNotice({ kind: "success", message: `Sent ${purchasePrintDocumentLabels[document].toLowerCase()} to printer (${preset.label}).` });
      }
    } catch (error) {
      setNotice({
        kind: "error",
        message: error instanceof Error ? error.message : "Unable to print this invoice. Please try again.",
      });
    } finally {
      actionLock.current = false;
      setBusyAction(null);
    }
  }

  async function handleDownloadPdf() {
    if (!invoice || !hints || actionLock.current) return;
    actionLock.current = true;
    setBusyAction("pdf");
    setNotice(null);
    const reference = invoice.supplierInvoiceNumber ?? invoice.invoiceNumber;
    const fileName = formatPrintFilename(reference, preset.id, document);
    try {
      const result = await downloadInvoicePdf(html, preset, hints, fileName);
      if (result.status === "print-dialog") {
        setNotice({
          kind: "success",
          message: `Opened print dialog for ${preset.label}. Choose “Save as PDF” as the destination.`,
        });
      } else if (result.status === "saved") {
        setNotice({
          kind: "success",
          message: `PDF created as ${fileName}. Sharing is unavailable on this device.`,
        });
      } else {
        setNotice({
          kind: "success",
          message: `Ready to save or share ${fileName}.`,
        });
      }
    } catch (error) {
      setNotice({
        kind: "error",
        message: error instanceof Error ? error.message : "Unable to create the PDF. Please try again.",
      });
    } finally {
      actionLock.current = false;
      setBusyAction(null);
    }
  }

  if (!invoice) {
    return (
      <>
        <Stack.Screen options={{ title: "Print / PDF" }} />
        <StatePanel
          kind={loadError ? "error" : "loading"}
          title={loadError ? "Unable to load invoice" : "Preparing invoice preview…"}
          message={loadError ?? undefined}
          actionLabel={loadError ? "Try again" : undefined}
          onAction={load}
        />
      </>
    );
  }

  const displayNumber = invoice.supplierInvoiceNumber ?? invoice.invoiceNumber;
  const pdfLabel = process.env.EXPO_OS === "web" ? "Save PDF" : "Share PDF";

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <Stack.Screen options={{ title: `Print · ${displayNumber}` }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="w-full max-w-3xl self-center gap-6 px-4 pb-6 pt-4 sm:px-6"
        contentInsetAdjustmentBehavior="automatic"
      >
        {hasDamage ? (
          <View className="gap-3 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark">
            <Text accessibilityRole="header" className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark">
              Documents to print
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {documentOptions.map(option => {
                const selected = option === document;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled: busyAction !== null }}
                    testID={`print-document-${option}`}
                    disabled={busyAction !== null}
                    onPress={() => {
                      setSelectedDocument(option);
                      setNotice(null);
                    }}
                    className={`min-h-12 flex-1 basis-[28%] items-center justify-center rounded-xl border px-2 py-2 active:opacity-80 ${
                      selected
                        ? "border-accent bg-accenttint dark:border-accent-dark dark:bg-accenttint-dark"
                        : "border-line bg-canvas dark:border-line-dark dark:bg-canvas-dark"
                    }`}
                  >
                    <Text className={`text-center text-body font-semibold ${selected ? "text-accent dark:text-accent-dark" : "text-ink dark:text-ink-dark"}`}>
                      {purchasePrintDocumentLabels[option]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
        {/* Print size picker */}
        <View
          className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark"
          style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
        >
          <View className="flex-row items-center justify-between gap-4">
            <View className="min-w-0 flex-1 gap-1">
              <Text
                accessibilityRole="header"
                className="text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
              >
                Print size
              </Text>
              <Text className="text-meta text-muted dark:text-muted-dark">
                {preset.description} · {preset.layout === "slip" ? "Thermal receipt layout" : "Sheet invoice layout"}
              </Text>
            </View>
            <ActionButton
              label="Business header"
              subtle
              compact
              icon={settingsIcon}
              onPress={openSettings}
              testID="open-print-settings"
            />
          </View>

          <View className="flex-row flex-wrap gap-2">
            {paperSizes.map(option => {
              const selected = option.id === paperSizeId;
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${option.label}, ${option.subtitle}`}
                  testID={`paper-size-${option.id}`}
                  disabled={busyAction !== null}
                  onPress={() => {
                    setPaperSizeId(option.id);
                    setNotice(null);
                  }}
                  className={`min-h-14 flex-1 basis-[46%] justify-center rounded-xl border px-4 py-2 active:opacity-80 sm:basis-[22%] ${
                    selected
                      ? "border-accent bg-accenttint dark:border-accent-dark dark:bg-accenttint-dark"
                      : "border-line bg-canvas dark:border-line-dark dark:bg-canvas-dark"
                  }`}
                  style={{
                    borderCurve: "continuous",
                    boxShadow: selected ? colors.shadows.subtleButton : undefined,
                  }}
                >
                  <Text
                    className={`text-body font-bold ${
                      selected ? "text-accent dark:text-accent-dark" : "text-ink dark:text-ink-dark"
                    }`}
                  >
                    {option.label}
                  </Text>
                  <Text
                    className={`text-meta ${
                      selected ? "text-accent dark:text-accent-dark" : "text-muted dark:text-muted-dark"
                    }`}
                  >
                    {option.subtitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text className="text-meta text-muted dark:text-muted-dark">
            Header: {formatBusinessHeaderSummary(settings)}
            {" · Reprinting uses the saved invoice record."}
          </Text>
        </View>

        {notice ? (
          <View
            className={`rounded-2xl border px-4 py-4 ${
              notice.kind === "error"
                ? "border-danger bg-dangersoft dark:border-danger-dark dark:bg-dangersoft-dark"
                : "border-accentborder bg-accenttint dark:border-accentborder-dark dark:bg-accenttint-dark"
            }`}
            style={{ borderCurve: "continuous" }}
          >
            <Text
              selectable
              accessibilityRole={notice.kind === "error" ? "alert" : "text"}
              className={`text-body ${
                notice.kind === "error"
                  ? "text-danger dark:text-danger-dark"
                  : "text-accent dark:text-accent-dark"
              }`}
            >
              {notice.message}
            </Text>
          </View>
        ) : null}

        {/* Live preview */}
        <View className="gap-4">
          <Text
            accessibilityRole="header"
            className="px-1 text-meta font-semibold uppercase tracking-widest text-muted dark:text-muted-dark"
          >
            Preview ({preset.label})
          </Text>
          <InvoicePaperPreview
            invoice={invoice}
            settings={settings}
            preset={preset}
            html={html}
            document={document}
          />
        </View>
      </ScrollView>

      <BottomActionBar maxWidthClass="max-w-3xl">
        <View className="flex-row gap-4">
          <ActionButton
            label={busyAction === "print" ? "Opening…" : `Print (${preset.label})`}
            icon={printIcon}
            busy={busyAction === "print"}
            disabled={busyAction !== null && busyAction !== "print"}
            onPress={() => void handlePrint()}
            testID="print-invoice-button"
            style={{ flex: 1 }}
          />
          <ActionButton
            label={busyAction === "pdf" ? "Creating…" : pdfLabel}
            secondary
            icon={downloadIcon}
            busy={busyAction === "pdf"}
            disabled={busyAction !== null && busyAction !== "pdf"}
            onPress={() => void handleDownloadPdf()}
            testID="download-pdf-button"
          />
        </View>
      </BottomActionBar>

      {settingsOpen ? (
        <PrintSettingsSheet
          key={settingsSession}
          isPresented={settingsOpen}
          initialSettings={settings}
          onDismiss={() => setSettingsOpen(false)}
          onSave={handleSaveSettings}
        />
      ) : null}
    </View>
  );
}
