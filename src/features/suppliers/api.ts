import { createMasterDataApi, readMasterRecord, type DirectoryInput, type MasterRecord } from "@/features/master-data/api";

export const suppliersApi = createMasterDataApi<MasterRecord, DirectoryInput>("suppliers", readMasterRecord);
