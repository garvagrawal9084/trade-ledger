import { Supplier } from "../models/supplier.ts";
import { createMasterDataService, serializeMasterRecord } from "./master-data.ts";

export const supplierService = createMasterDataService(Supplier, serializeMasterRecord);
