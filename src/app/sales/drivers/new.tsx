import { driversApi } from "@/features/drivers/api";
import { DirectoryForm } from "@/features/master-data/directory-form";

export default function NewDriverScreen() {
  return <DirectoryForm api={driversApi} singular="driver" returnHref="/sales/drivers" />;
}
