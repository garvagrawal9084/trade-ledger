import { createMasterDataApi, readMasterRecord, type DirectoryInput, type MasterRecord } from "@/features/master-data/api";

export const areasApi = createMasterDataApi<MasterRecord, DirectoryInput>("areas", readMasterRecord);
