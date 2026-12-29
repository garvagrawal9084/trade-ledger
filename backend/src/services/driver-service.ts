import { Driver } from "../models/driver.ts";
import { createMasterDataService, serializeMasterRecord } from "./master-data.ts";

export const driverService = createMasterDataService(Driver, serializeMasterRecord);
