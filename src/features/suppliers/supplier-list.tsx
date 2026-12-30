import { MasterListScreen } from "@/features/master-data/list-screen";
import { suppliersApi } from "./api";

export function SupplierList() {
  return <MasterListScreen api={suppliersApi} singular="supplier" plural="suppliers"
    createHref="/purchases/suppliers/new" editHref={id => ({ pathname: "/purchases/suppliers/[id]", params: { id } })} />;
}
