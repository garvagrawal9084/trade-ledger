import { Area } from "../models/area.ts";
import { createMasterDataService, serializeMasterRecord } from "./master-data.ts";

export const areaService = createMasterDataService(Area, serializeMasterRecord);
