import { useLocalSearchParams } from "expo-router";
import { driversApi } from "@/features/drivers/api";
import { DirectoryForm } from "@/features/master-data/directory-form";

export default function EditDriverScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DirectoryForm key={id} id={id} api={driversApi} singular="driver" returnHref="/sales/drivers" />;
}
