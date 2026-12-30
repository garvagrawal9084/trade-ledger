import { suppliersApi } from "@/features/suppliers/api";
import { DirectoryForm } from "@/features/master-data/directory-form";

export default function NewSupplierScreen() {
  return <DirectoryForm api={suppliersApi} singular="supplier" returnHref="/purchases/suppliers" />;
}
