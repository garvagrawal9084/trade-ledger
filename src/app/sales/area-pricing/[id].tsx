import { useLocalSearchParams } from "expo-router";
import { AreaPricingScreen } from "@/features/sales/area-pricing-screen";

export default function AreaPricingRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AreaPricingScreen areaId={id} />;
}
