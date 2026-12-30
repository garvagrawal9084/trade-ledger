import { useLocalSearchParams } from "expo-router";
import { suppliersApi } from "@/features/suppliers/api";
import { DirectoryForm } from "@/features/master-data/directory-form";

export default function EditSupplierScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DirectoryForm key={id} id={id} api={suppliersApi} singular="supplier" returnHref="/purchases/suppliers" />;
}
