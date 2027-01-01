import { Types, type PipelineStage } from "mongoose";
import { Product, Supplier, SupplierProduct } from "../models/index.ts";
import { ApiError } from "../utils/api-error.ts";
import type { SupplierProductListOptions } from "../validators/master-data.ts";

type JoinedTerm = {
  _id: Types.ObjectId;
  __v?: number;
  supplierId: Types.ObjectId;
  productId: Types.ObjectId;
  purchasePriceMinor: number;
  less: { type: string; percentage?: Types.Decimal128 | null; amountMinor?: number | null };
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  product: { name: string; unit?: string | null; piecesPerCrate?: number | null; currency: string; active: boolean };
  supplier: { name: string; active: boolean };
};

const joins: PipelineStage[] = [
  { $lookup: { from: "products", localField: "productId", foreignField: "_id", as: "product" } },
  { $unwind: "$product" },
  { $lookup: { from: "suppliers", localField: "supplierId", foreignField: "_id", as: "supplier" } },
  { $unwind: "$supplier" },
];

function serialize(term: JoinedTerm) {
  return {
    id: term._id.toHexString(), name: term.product.name,
    supplierId: term.supplierId.toHexString(), supplierName: term.supplier.name,
    productId: term.productId.toHexString(), productName: term.product.name,
    productActive: term.product.active, supplierActive: term.supplier.active,
    unit: term.product.unit ?? null, piecesPerCrate: term.product.piecesPerCrate ?? null, currency: term.product.currency,
    purchasePriceMinor: term.purchasePriceMinor,
    less: { type: term.less.type, percentage: term.less.percentage?.toString() ?? null, amountMinor: term.less.amountMinor ?? null },
    active: term.active, version: term.__v ?? 0, createdAt: term.createdAt.toISOString(), updatedAt: term.updatedAt.toISOString(),
  };
}

async function get(id: string) {
  const [term] = await SupplierProduct.aggregate<JoinedTerm>([{ $match: { _id: new Types.ObjectId(id) } }, ...joins]);
  if (!term) throw new ApiError(404, "NOT_FOUND", "Supplier product pricing not found.");
  return serialize(term);
}

async function requireActiveReferences(productId: unknown, supplierId: unknown) {
  const [product, supplier] = await Promise.all([Product.findById(productId), Supplier.findById(supplierId)]);
  if (!product?.active || !supplier?.active) throw new ApiError(400, "VALIDATION_ERROR", "Choose an active product and supplier.");
}

export const supplierProductService = {
  async list({ supplierId, productId, search, status, page, limit }: SupplierProductListOptions) {
    const match: Record<string, unknown> = {};
    if (supplierId) match.supplierId = new Types.ObjectId(supplierId);
    if (productId) match.productId = new Types.ObjectId(productId);
    if (status !== "all") match.active = status === "active";
    const related: Record<string, unknown> = {};
    if (status === "active") { related["product.active"] = true; related["supplier.active"] = true; }
    if (search) related[productId ? "supplier.name" : "product.name"] = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const [result] = await SupplierProduct.aggregate<{ records: JoinedTerm[]; count: { total: number }[] }>([
      { $match: match }, ...joins, { $match: related },
      { $facet: {
        records: [
          { $sort: { "product.name": 1, "supplier.name": 1, _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
        ],
        count: [{ $count: "total" }],
      } },
    ]);
    const total = result?.count[0]?.total ?? 0;
    return { data: (result?.records ?? []).map(serialize), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  },
  get,
  async create(fields: Record<string, unknown>) {
    await requireActiveReferences(fields.productId, fields.supplierId);
    const term = await SupplierProduct.create(fields);
    return get(term.id);
  },
  async update(id: string, fields: Record<string, unknown>, expectedVersion?: number) {
    const term = await SupplierProduct.findById(id);
    if (!term) throw new ApiError(404, "NOT_FOUND", "Supplier product pricing not found.");
    if (expectedVersion !== undefined && (term.__v ?? 0) !== expectedVersion) {
      throw new ApiError(409, "CONFLICT", "This pricing record changed. Refresh it and try again.");
    }
    if (fields.active === true) await requireActiveReferences(term.productId, term.supplierId);
    term.set(fields);
    await term.save();
    return get(term.id);
  },
};
