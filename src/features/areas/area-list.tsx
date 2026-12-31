import { MasterListScreen } from "@/features/master-data/list-screen";
import { areasApi } from "./api";

export function AreaList() {
  return <MasterListScreen api={areasApi} singular="area" plural="areas"
    createHref="/sales/areas/new" editHref={id => ({ pathname: "/sales/areas/[id]", params: { id } })}
    recordIcon={{ ios: "map.fill", android: "location_on", web: "location_on" }}
    tone="cobalt" />;
}
