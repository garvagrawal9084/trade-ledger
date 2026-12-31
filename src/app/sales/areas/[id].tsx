import { useLocalSearchParams } from "expo-router";
import { areasApi } from "@/features/areas/api";
import { DirectoryForm } from "@/features/master-data/directory-form";

export default function EditAreaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DirectoryForm key={id} id={id} api={areasApi} singular="area" returnHref="/sales/areas" />;
}
