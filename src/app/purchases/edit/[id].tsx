import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StatePanel } from "@/components/ui/state-panel";
import { getPurchase, type PurchaseDetail } from "@/features/purchases/purchase-api";
import { PurchaseInvoiceScreen } from "@/features/purchases/purchase-invoice-screen";
import { errorMessage, invalidateScreenReads } from "@/services/api";

export default function EditPurchaseInvoiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [purchase, setPurchase] = useState<PurchaseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getPurchase(id, controller.signal)
      .then(value => {
        if (controller.signal.aborted) return;
        if (value.status === "cancelled") {
          setError("Cancelled purchase invoices cannot be edited.");
          setPurchase(null);
        } else if (value.status !== "finalized") {
          setError("Only finalized purchase invoices can be edited.");
          setPurchase(null);
        } else {
          setPurchase(value);
          setError(null);
        }
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [id, reload]);

  if (!purchase) {
    return (
      <>
        <Stack.Screen options={{ title: "Edit purchase invoice" }} />
        <StatePanel
          kind={error ? "error" : "loading"}
          title={error ? "Unable to edit invoice" : "Loading invoice…"}
          message={error ?? undefined}
          actionLabel={
            error &&
            error !== "Cancelled purchase invoices cannot be edited." &&
            error !== "Only finalized purchase invoices can be edited."
              ? "Try again"
              : undefined
          }
          onAction={() => { invalidateScreenReads(); setReload(value => value + 1); }}
        />
      </>
    );
  }

  return <PurchaseInvoiceScreen key={`${purchase.id}-${purchase.version}`} mode="edit" initialPurchase={purchase} />;
}
