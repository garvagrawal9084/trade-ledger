import { useLocalSearchParams } from "expo-router";
import { PurchasePrintScreen } from "@/features/printing/purchase-print-screen";

export default function PurchaseInvoicePrintRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PurchasePrintScreen invoiceId={id} />;
}
