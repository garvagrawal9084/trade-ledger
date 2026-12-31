import { areasApi } from "@/features/areas/api";
import { DirectoryForm } from "@/features/master-data/directory-form";

export default function NewAreaScreen() {
  return <DirectoryForm api={areasApi} singular="area" returnHref="/sales/areas" />;
}
