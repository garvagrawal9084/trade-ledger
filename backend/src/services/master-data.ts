import type { Model, QueryFilter, Types } from "mongoose";
import { ApiError } from "../utils/api-error.ts";
import type { ListOptions } from "../validators/master-data.ts";

type MasterFields = {
  __v?: number;
  name: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type MasterDocument = MasterFields & { _id: Types.ObjectId };

export function serializeMasterRecord(document: MasterDocument) {
  return {
    id: document._id.toHexString(),
    name: document.name,
    active: document.active,
    version: document.__v ?? 0,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}

export function createMasterDataService<Raw extends MasterFields, Response>(
  model: Model<Raw>,
  serialize: (document: Raw & { _id: Types.ObjectId }) => Response,
) {
  async function findRecord(id: string) {
    const record = await model.findById(id).exec();
    if (!record) {
      throw new ApiError(404, "NOT_FOUND", `${model.modelName} not found.`);
    }
    return record;
  }

  return {
    async list(options: ListOptions) {
      const { search, status, page, limit } = options;
      const filter: QueryFilter<Raw> = {};

      if (status !== "all") filter.active = status === "active";
      if (search) {
        const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.name = new RegExp(escapedSearch, "i");
      }

      const [records, total] = await Promise.all([
        model
          .find(filter)
          .sort({ name: 1, _id: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean<(Raw & { _id: Types.ObjectId })[]>()
          .exec(),
        model.countDocuments(filter).exec(),
      ]);

      return {
        data: records.map(serialize),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      };
    },

    async get(id: string) {
      const record = await model.findById(id).lean<Raw & { _id: Types.ObjectId }>().exec();
      if (!record) {
        throw new ApiError(404, "NOT_FOUND", `${model.modelName} not found.`);
      }
      return serialize(record);
    },

    async create(fields: Record<string, unknown>) {
      const record = new model(fields);
      await record.save();
      return serialize(record);
    },

    async update(id: string, fields: Record<string, unknown>, expectedVersion?: number) {
      const record = await findRecord(id);
      if (expectedVersion !== undefined && (record.__v ?? 0) !== expectedVersion) {
        throw new ApiError(409, "CONFLICT", "This record changed. Refresh it and try again.");
      }
      record.set(fields);
      await record.save();
      return serialize(record);
    },
  };
}
