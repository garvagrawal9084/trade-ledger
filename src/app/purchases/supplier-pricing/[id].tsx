import { useLocalSearchParams } from "expo-router";
import { SupplierPricingScreen } from "@/features/purchases/supplier-pricing-screen";

export default function SupplierPricingRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SupplierPricingScreen supplierId={id} />;
}
