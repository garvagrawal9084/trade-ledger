import { Types, type PipelineStage } from "mongoose";
import { Area, AreaProduct, Product } from "../models/index.ts";
import { ApiError } from "../utils/api-error.ts";
import type { AreaProductListOptions } from "../validators/master-data.ts";

type JoinedTerm = {
  _id: Types.ObjectId;
  __v?: number;
  areaId: Types.ObjectId;
  productId: Types.ObjectId;
  salePriceMinor: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  product: { name: string; unit?: string | null; piecesPerCrate?: number | null; currency: string; active: boolean };
  area: { name: string; active: boolean };
};

const joins: PipelineStage[] = [
  { $lookup: { from: "products", localField: "productId", foreignField: "_id", as: "product" } },
  { $unwind: "$product" },
  { $lookup: { from: "areas", localField: "areaId", foreignField: "_id", as: "area" } },
  { $unwind: "$area" },
];

function serialize(term: JoinedTerm) {
  return {
    id: term._id.toHexString(),
    name: term.product.name,
    areaId: term.areaId.toHexString(),
    areaName: term.area.name,
    productId: term.productId.toHexString(),
    productName: term.product.name,
    productActive: term.product.active,
    areaActive: term.area.active,
    unit: term.product.unit ?? null,
    piecesPerCrate: term.product.piecesPerCrate ?? null,
    currency: term.product.currency,
    salePriceMinor: term.salePriceMinor,
    active: term.active,
    version: term.__v ?? 0,
    createdAt: term.createdAt.toISOString(),
    updatedAt: term.updatedAt.toISOString(),
  };
}

async function get(id: string) {
  const [term] = await AreaProduct.aggregate<JoinedTerm>([
    { $match: { _id: new Types.ObjectId(id) } },
    ...joins,
  ]);
  if (!term) throw new ApiError(404, "NOT_FOUND", "Area product pricing not found.");
  return serialize(term);
}

async function requireActiveReferences(productId: unknown, areaId: unknown) {
  const [product, area] = await Promise.all([Product.findById(productId), Area.findById(areaId)]);
  if (!product?.active || !area?.active) {
    throw new ApiError(400, "VALIDATION_ERROR", "Choose an active product and area.");
  }
}

export const areaProductService = {
  async list({ areaId, productId, search, status, page, limit }: AreaProductListOptions) {
    const match: Record<string, unknown> = {};
    if (areaId) match.areaId = new Types.ObjectId(areaId);
    if (productId) match.productId = new Types.ObjectId(productId);
    if (status !== "all") match.active = status === "active";

    const related: Record<string, unknown> = {};
    if (status === "active") {
      related["product.active"] = true;
      related["area.active"] = true;
    }
    if (search) {
      related[productId ? "area.name" : "product.name"] = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i",
      );
    }

    const [result] = await AreaProduct.aggregate<{
      records: JoinedTerm[];
      count: { total: number }[];
    }>([
      { $match: match },
      ...joins,
      { $match: related },
      { $facet: {
        records: [
          { $sort: { "product.name": 1, "area.name": 1, _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
        ],
        count: [{ $count: "total" }],
      } },
    ]);
    const total = result?.count[0]?.total ?? 0;
    return {
      data: (result?.records ?? []).map(serialize),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  },
  get,
  async create(fields: Record<string, unknown>) {
    await requireActiveReferences(fields.productId, fields.areaId);
    const term = await AreaProduct.create(fields);
    return get(term.id);
  },
  async update(id: string, fields: Record<string, unknown>, expectedVersion?: number) {
    const term = await AreaProduct.findById(id);
    if (!term) throw new ApiError(404, "NOT_FOUND", "Area product pricing not found.");
    if (expectedVersion !== undefined && (term.__v ?? 0) !== expectedVersion) {
      throw new ApiError(409, "CONFLICT", "This pricing record changed. Refresh it and try again.");
    }
    if (fields.active === true) await requireActiveReferences(term.productId, term.areaId);
    term.set(fields);
    await term.save();
    return get(term.id);
  },
};
