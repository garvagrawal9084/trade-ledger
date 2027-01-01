import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StatePanel } from "@/components/ui/state-panel";
import { DispatchFormScreen } from "@/features/sales/dispatch-form-screen";
import { getDriverSale, type DriverSaleDetail } from "@/features/sales/driver-sale-api";
import { errorMessage, invalidateScreenReads } from "@/services/api";

export default function EditDriverDispatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [sale, setSale] = useState<DriverSaleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getDriverSale(id, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) {
          if (value.status === "cancelled") {
            setError("Cancelled invoices cannot be edited.");
            setSale(null);
          } else {
            setSale(value);
            setError(null);
          }
        }
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [id, reload]);

  if (!sale) {
    return (
      <>
        <Stack.Screen options={{ title: "Edit invoice" }} />
        <StatePanel
          kind={error ? "error" : "loading"}
          title={error ? "Unable to edit invoice" : "Loading invoice…"}
          message={error ?? undefined}
          actionLabel={error && error !== "Cancelled invoices cannot be edited." ? "Try again" : undefined}
          onAction={() => { invalidateScreenReads(); setReload(value => value + 1); }}
        />
      </>
    );
  }

  return <DispatchFormScreen key={`${sale.id}-${sale.version}`} mode="edit" initialSale={sale} />;
}
