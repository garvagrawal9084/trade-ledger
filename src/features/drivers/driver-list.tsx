import { MasterListScreen } from "@/features/master-data/list-screen";
import { driversApi } from "./api";

export function DriverList() {
  return <MasterListScreen api={driversApi} singular="driver" plural="drivers"
    createHref="/sales/drivers/new" editHref={id => ({ pathname: "/sales/drivers/[id]", params: { id } })}
    recordIcon={{ ios: "truck.box.fill", android: "local_shipping", web: "local_shipping" }}
    tone="sky" />;
}
