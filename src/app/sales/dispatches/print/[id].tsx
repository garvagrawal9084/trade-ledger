import { useLocalSearchParams } from "expo-router";
import { TransactionPrintScreen } from "@/features/printing/transaction-print-screen";

export default function DriverDispatchPrintRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TransactionPrintScreen kind="dispatch" id={id} />;
}
