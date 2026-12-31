import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { getPrintPageMetrics, type PaperSizePreset, type PrintContentHints } from "./paper-sizes";

export type PrintResult = { status: "printed" | "cancelled" | "print-dialog" };
export type DownloadResult = { status: "shared" | "saved" | "print-dialog"; uri?: string };

function isCancellation(error: unknown) {
  if (!(error instanceof Error)) return false;
  return /cancel/i.test(error.message);
}

function printHtmlOnWeb(html: string): Promise<PrintResult> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined" || typeof window === "undefined") {
      reject(new Error("Printing is unavailable in this environment."));
      return;
    }

    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.visibility = "hidden";

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      iframe.remove();
    };

    iframe.onload = () => {
      const frameWindow = iframe.contentWindow;
      if (!frameWindow) {
        cleanup();
        reject(new Error("Unable to prepare the document for printing."));
        return;
      }
      const timer = window.setTimeout(cleanup, 60_000);
      frameWindow.addEventListener(
        "afterprint",
        () => {
          window.clearTimeout(timer);
          cleanup();
        },
        { once: true },
      );
      frameWindow.requestAnimationFrame(() => {
        try {
          frameWindow.focus();
          frameWindow.print();
          resolve({ status: "print-dialog" });
        } catch (error) {
          window.clearTimeout(timer);
          cleanup();
          reject(error instanceof Error ? error : new Error("Unable to open the print dialog."));
        }
      });
    };

    iframe.onerror = () => {
      cleanup();
      reject(new Error("Unable to load the document print preview."));
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}

function stageNamedPdf(sourceUri: string, fileName: string) {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]+/g, "-");
  try {
    const source = new File(sourceUri);
    const target = new File(Paths.cache, safeName);
    source.copySync(target, { overwrite: true });
    return target.uri;
  } catch {
    console.warn("[printing] Failed to stage named PDF copy; using generated URI");
    return sourceUri;
  }
}

export async function printInvoiceDocument(
  html: string,
  preset: PaperSizePreset,
  hints: PrintContentHints,
): Promise<PrintResult> {
  if (process.env.EXPO_OS === "web") {
    return printHtmlOnWeb(html);
  }

  const metrics = getPrintPageMetrics(preset, hints);
  try {
    await Print.printAsync({
      html,
      width: metrics.widthPt,
      height: metrics.heightPt,
      ...(metrics.widthPt > metrics.heightPt ? { orientation: Print.Orientation.landscape } : {}),
      ...(process.env.EXPO_OS === "ios" ? { margins: metrics.marginsPt } : {}),
    });
    return { status: "printed" };
  } catch (error) {
    if (isCancellation(error)) {
      return { status: "cancelled" };
    }
    console.warn("[printing] Native print failed", { paperSize: preset.id });
    throw error;
  }
}

export async function downloadInvoicePdf(
  html: string,
  preset: PaperSizePreset,
  hints: PrintContentHints,
  fileName: string,
): Promise<DownloadResult> {
  if (process.env.EXPO_OS === "web") {
    await printHtmlOnWeb(html);
    return { status: "print-dialog" };
  }

  const metrics = getPrintPageMetrics(preset, hints);
  try {
    const file = await Print.printToFileAsync({
      html,
      width: metrics.widthPt,
      height: metrics.heightPt,
      ...(process.env.EXPO_OS === "ios" ? { margins: metrics.marginsPt } : {}),
      base64: false,
    });
    const shareUri = stageNamedPdf(file.uri, fileName);
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      return { status: "saved", uri: shareUri };
    }
    await Sharing.shareAsync(shareUri, {
      UTI: "com.adobe.pdf",
      mimeType: "application/pdf",
      dialogTitle: fileName,
    });
    return { status: "shared", uri: shareUri };
  } catch (error) {
    console.warn("[printing] PDF generation or sharing failed", { paperSize: preset.id });
    throw error;
  }
}
