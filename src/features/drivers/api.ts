import { createMasterDataApi, readMasterRecord, type DirectoryInput, type MasterRecord } from "@/features/master-data/api";

export const driversApi = createMasterDataApi<MasterRecord, DirectoryInput>("drivers", readMasterRecord);
