import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { errorMessage } from "@/services/api";
import { getPaperSize } from "./paper-sizes";
import { downloadInvoicePdf, printInvoiceDocument } from "./print-actions";

type Props = {
  buildHtml: () => string;
  fileName: string;
  disabled?: boolean;
};

const paper = getPaperSize("a4");
// A4 has a fixed height, so roll-height estimation is unnecessary.
const hints = { itemCount: 0, supplierCount: 0, paymentCount: 0, hasBusinessContact: false };

export function A4PrintActions({ buildHtml, fileName, disabled }: Props) {
  const lock = useRef(false);
  const [busy, setBusy] = useState<"print" | "pdf" | null>(null);
  const [notice, setNotice] = useState<{ fileName: string; error: boolean; message: string } | null>(null);

  async function run(action: "print" | "pdf") {
    if (disabled || lock.current) return;
    lock.current = true;
    setBusy(action);
    setNotice(null);
    const inform = (message: string, error = false) => setNotice({ fileName, message, error });
    try {
      const html = buildHtml();
      if (action === "print") {
        const result = await printInvoiceDocument(html, paper, hints);
        inform(result.status === "cancelled" ? "Printing cancelled." : "Opened system printing.");
      } else {
        const result = await downloadInvoicePdf(html, paper, hints, fileName);
        if (result.status === "print-dialog") inform("Choose Save as PDF in the print dialog.");
        else if (result.status === "saved") inform(`PDF created at ${result.uri}. Sharing is unavailable on this device.`);
        else inform("PDF ready to save or share.");
      }
    } catch (failure) {
      inform(errorMessage(failure), true);
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  return (
    <View className="gap-2">
      <View className="flex-row gap-2">
        <ActionButton
          label="Print (A4)"
          secondary
          icon={{ ios: "printer", android: "print", web: "print" }}
          disabled={disabled || busy !== null}
          busy={busy === "print"}
          onPress={() => void run("print")}
          testID="print-a4-button"
          style={{ flex: 1 }}
        />
        <ActionButton
          label={process.env.EXPO_OS === "web" ? "Save PDF" : "Share PDF"}
          icon={{ ios: "square.and.arrow.up", android: "download", web: "download" }}
          disabled={disabled || busy !== null}
          busy={busy === "pdf"}
          onPress={() => void run("pdf")}
          testID="share-a4-pdf-button"
          style={{ flex: 1 }}
        />
      </View>
      {notice?.fileName === fileName ? (
        <Text
          selectable
          accessibilityRole={notice.error ? "alert" : "text"}
          className={notice.error ? "text-meta text-danger dark:text-danger-dark" : "text-meta text-muted dark:text-muted-dark"}
        >
          {notice.message}
        </Text>
      ) : null}
    </View>
  );
}
