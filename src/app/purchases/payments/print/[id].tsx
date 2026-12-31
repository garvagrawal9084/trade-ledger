import { useLocalSearchParams } from "expo-router";
import { TransactionPrintScreen } from "@/features/printing/transaction-print-screen";

export default function PaymentPrintRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TransactionPrintScreen kind="payment" id={id} />;
}
