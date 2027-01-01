import { createHash } from "node:crypto";
import mongoose, { Types } from "mongoose";
import { AuditLog, Counter, Payment, Product, Purchase, PurchaseCredit, Supplier, SupplierCreditBalance, SupplierProduct } from "../models/index.ts";
import { decimalAtMost, decimalsAddTo, isNonnegativeDecimal } from "../models/fields.ts";
import { ApiError, invalidInput } from "../utils/api-error.ts";
import { computeOutstandingMinor, isValidBusinessDate, isValidObjectId } from "../utils/payment-validation.ts";
import { calculatePurchaseLine, calculateSupplierInvoiceTotals, sumMinorAmounts, sumSignedMinorAmounts } from "../utils/purchase-calculation.ts";
import { parseRecordId, readDiscount, type DiscountInput } from "../validators/master-data.ts";

function object(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalidInput("Expected an object.");
  return value as Record<string, unknown>;
}

function money(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw invalidInput("Enter a nonnegative amount in minor units.");
  return value;
}

function optionalMoney(value: unknown) {
  if (value === undefined || value === null) return 0;
  return money(value);
}

function optionalSignedMoney(value: unknown) {
  if (value === undefined || value === null) return 0;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw invalidInput("Enter a valid adjustment amount in minor units.");
  return value;
}

function nonnegativeInteger(value: unknown, field: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw invalidInput(`${field} must be a nonnegative whole number.`);
  }
  return value;
}

function positiveInteger(value: unknown, field: string, fallback: number) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw invalidInput(`${field} must be a positive integer.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw invalidInput(`${field} must be a positive integer.`);
  }
  return parsed;
}

function readVersion(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw invalidInput("version must be a nonnegative integer.");
  }
  return value;
}

function readOptionalReason(value: unknown) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw invalidInput("Reason must be a string.");
  const trimmed = value.trim();
  if (trimmed.length > 500) throw invalidInput("Reason must be at most 500 characters.");
  return trimmed;
}

function quantity(value: unknown) {
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value)) throw invalidInput("Enter a valid quantity.");
  try {
    const result = Types.Decimal128.fromString(value);
    if (isNonnegativeDecimal(result)) return result;
  } catch { /* Invalid Decimal128 input is handled below. */ }
  throw invalidInput("Enter a valid exact decimal quantity.");
}

function discountJson(value: DiscountInput) {
  return { type: value.type, percentage: value.percentage?.toString() ?? null, amountMinor: value.amountMinor ?? null };
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type PurchaseListOptions = {
  page: number;
  limit: number;
  status: "all" | "draft" | "finalized" | "cancelled";
  businessDate?: string;
  startDate?: string;
  endDate?: string;
  supplierId?: string;
  productId?: string;
  invoiceNumber?: string;
};

export function parsePurchaseListOptions(query: unknown): PurchaseListOptions {
  const input = object(query);
  const allowed = [
    "page",
    "limit",
    "status",
    "businessDate",
    "startDate",
    "endDate",
    "supplierId",
    "productId",
    "invoiceNumber",
  ];
  if (Object.keys(input).some(key => !allowed.includes(key))) {
    throw invalidInput("Unknown query parameter.");
  }

  const page = positiveInteger(input.page, "page", 1);
  const limit = positiveInteger(input.limit, "limit", 20);
  if (limit > 100) throw invalidInput("limit cannot exceed 100.");
  if (!Number.isSafeInteger((page - 1) * limit)) {
    throw invalidInput("page is outside the supported range.");
  }

  const status = input.status === undefined ? "all" : input.status;
  if (status !== "all" && status !== "draft" && status !== "finalized" && status !== "cancelled") {
    throw invalidInput("status must be all, draft, finalized or cancelled.");
  }

  let businessDate: string | undefined;
  let startDate: string | undefined;
  let endDate: string | undefined;
  if (input.businessDate !== undefined) {
    if (!isValidBusinessDate(input.businessDate)) throw invalidInput("Enter a valid business date filter.");
    businessDate = input.businessDate;
  }
  if (input.startDate !== undefined) {
    if (!isValidBusinessDate(input.startDate)) throw invalidInput("Enter a valid start date filter.");
    startDate = input.startDate;
  }
  if (input.endDate !== undefined) {
    if (!isValidBusinessDate(input.endDate)) throw invalidInput("Enter a valid end date filter.");
    endDate = input.endDate;
  }
  if (businessDate && (startDate || endDate)) {
    throw invalidInput("Use either businessDate or startDate/endDate, not both.");
  }
  if (startDate && endDate && startDate > endDate) {
    throw invalidInput("Start date cannot be after end date.");
  }

  let supplierId: string | undefined;
  if (input.supplierId !== undefined) {
    if (!isValidObjectId(input.supplierId)) throw invalidInput("supplierId must be a valid MongoDB ObjectId.");
    supplierId = input.supplierId.toLowerCase();
  }

  let productId: string | undefined;
  if (input.productId !== undefined) {
    if (!isValidObjectId(input.productId)) throw invalidInput("productId must be a valid MongoDB ObjectId.");
    productId = input.productId.toLowerCase();
  }

  let invoiceNumber: string | undefined;
  if (input.invoiceNumber !== undefined) {
    if (typeof input.invoiceNumber !== "string" || input.invoiceNumber.length > 100) {
      throw invalidInput("invoiceNumber must be a string of at most 100 characters.");
    }
    const trimmed = input.invoiceNumber.trim();
    if (trimmed) invoiceNumber = trimmed;
  }

  return { page, limit, status, businessDate, startDate, endDate, supplierId, productId, invoiceNumber };
}

export function parsePurchaseInput(body: unknown) {
  const input = object(body);
  const legacy = !Object.hasOwn(input, "suppliers");
  const allowed = legacy
    ? ["businessDate", "supplierId", "supplierInvoiceNumber", "idempotencyKey", "creditAppliedMinor", "tradeDiscount1Minor", "tradeDiscount2Minor", "roundOffMinor", "items"]
    : ["businessDate", "idempotencyKey", "supplierInvoiceNumber", "suppliers"];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw invalidInput("Unknown purchase field.");
  const businessDate = input.businessDate;
  if (typeof businessDate !== "string" || !isValidBusinessDate(businessDate)) throw invalidInput("Enter a valid purchase date.");
  if (typeof input.idempotencyKey !== "string" || !input.idempotencyKey.trim() || input.idempotencyKey.length > 200) throw invalidInput("A purchase request ID is required.");
  if (!legacy && input.supplierInvoiceNumber !== undefined && typeof input.supplierInvoiceNumber !== "string") throw invalidInput("Enter a valid invoice number.");
  const groups = legacy ? [input] : input.suppliers;
  if (!Array.isArray(groups) || !groups.length) throw invalidInput("Add at least one supplier.");
  const suppliers = groups.map(value => parseSupplierPurchase(value, legacy));
  if (new Set(suppliers.map(supplier => supplier.supplierId)).size !== suppliers.length) throw invalidInput("A supplier can appear only once in an invoice.");
  const supplierInvoiceNumber = legacy ? suppliers[0].supplierInvoiceNumber : String(input.supplierInvoiceNumber ?? "").trim();
  return { businessDate, idempotencyKey: input.idempotencyKey.trim(), supplierInvoiceNumber, suppliers, legacy };
}

export type PurchaseEditInput = {
  version: number;
  businessDate: string;
  supplierInvoiceNumber: string;
  reason: string;
  suppliers: SupplierPurchaseInput[];
};

export function parsePurchaseEditInput(body: unknown): PurchaseEditInput {
  const input = object(body);
  const allowed = ["version", "businessDate", "supplierInvoiceNumber", "reason", "suppliers"];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw invalidInput("Unknown purchase edit field.");
  const version = readVersion(input.version);
  if (typeof input.businessDate !== "string" || !isValidBusinessDate(input.businessDate)) {
    throw invalidInput("Enter a valid purchase date.");
  }
  if (input.supplierInvoiceNumber !== undefined && typeof input.supplierInvoiceNumber !== "string") {
    throw invalidInput("Enter a valid invoice number.");
  }
  const supplierInvoiceNumber = String(input.supplierInvoiceNumber ?? "").trim();
  if (supplierInvoiceNumber.length > 100) {
    throw invalidInput("Invoice number must be at most 100 characters.");
  }
  const reason = readOptionalReason(input.reason);
  if (!Array.isArray(input.suppliers) || !input.suppliers.length) {
    throw invalidInput("Add at least one supplier.");
  }
  const suppliers = input.suppliers.map(value => parseSupplierPurchase(value, false));
  if (new Set(suppliers.map(supplier => supplier.supplierId)).size !== suppliers.length) {
    throw invalidInput("A supplier can appear only once in an invoice.");
  }
  return { version, businessDate: input.businessDate, supplierInvoiceNumber, reason, suppliers };
}

export type PurchaseCancelInput = {
  reason: string;
  version?: number;
};

export function parsePurchaseCancelInput(body: unknown): PurchaseCancelInput {
  const input = object(body);
  if (Object.keys(input).some(key => key !== "reason" && key !== "version")) {
    throw invalidInput("Unknown cancellation field.");
  }
  if (typeof input.reason !== "string" || !input.reason.trim()) {
    throw invalidInput("Enter a reason for cancelling this purchase invoice.");
  }
  const reason = input.reason.trim();
  if (reason.length > 500) {
    throw invalidInput("Cancellation reason must be at most 500 characters.");
  }
  const version = input.version === undefined ? undefined : readVersion(input.version);
  return { reason, version };
}

function parseSupplierPurchase(value: unknown, legacy: boolean) {
  const input = object(value);
  if (!legacy && Object.keys(input).some(key => !["supplierId", "supplierInvoiceNumber", "creditAppliedMinor", "tradeDiscount1Minor", "tradeDiscount2Minor", "roundOffMinor", "items"].includes(key))) throw invalidInput("Unknown supplier purchase field.");
  if (input.supplierInvoiceNumber !== undefined && typeof input.supplierInvoiceNumber !== "string") throw invalidInput("Enter a valid supplier invoice reference.");
  if (!Array.isArray(input.items) || !input.items.length) throw invalidInput("Add at least one product for each supplier.");

  const items = input.items.map(value => {
    const row = object(value);
    if (Object.keys(row).some(key => !["productId", "quantity", "crateCount", "loosePieces", "damagedQuantity", "unitPriceMinor", "less", "damageCreditMinor"].includes(key))) throw invalidInput("Unknown purchase line field.");
    const hasCrateInput = Object.hasOwn(row, "crateCount") || Object.hasOwn(row, "loosePieces");
    const damaged = quantity(row.damagedQuantity);
    const credit = money(row.damageCreditMinor);
    if (credit && decimalAtMost(damaged, Types.Decimal128.fromString("0"))) throw invalidInput("Damage credit requires a damaged quantity.");
    const less = readDiscount(row.less, "less");
    if (!less) throw invalidInput("Choose a LESS type for every line.");
    const unitPriceMinor = money(row.unitPriceMinor);
    const productId = parseRecordId(row.productId);
    const normalizedProductId = legacy ? productId : productId.toLowerCase();

    if (hasCrateInput) {
      if (!Object.hasOwn(row, "crateCount")) throw invalidInput("Enter the number of crates.");
      const crateCount = nonnegativeInteger(row.crateCount, "crateCount");
      const loosePieces = row.loosePieces === undefined ? 0 : nonnegativeInteger(row.loosePieces, "loosePieces");
      if (crateCount === 0 && loosePieces === 0) throw invalidInput("Enter at least one crate or loose piece.");
      const submittedQuantity = Object.hasOwn(row, "quantity") && row.quantity !== null ? quantity(row.quantity) : null;
      return {
        productId: normalizedProductId,
        quantity: submittedQuantity,
        crateCount,
        loosePieces,
        damagedQuantity: damaged,
        unitPriceMinor,
        less,
        damageCreditMinor: credit,
        grossAmountMinor: null as number | null,
        discountAmountMinor: null as number | null,
        totalAmountMinor: null as number | null,
      };
    }

    const delivered = quantity(row.quantity);
    if (decimalAtMost(delivered, Types.Decimal128.fromString("0")) || !decimalAtMost(damaged, delivered)) throw invalidInput("Enter a positive quantity and damage no greater than the quantity.");
    try {
      const amounts = calculatePurchaseLine(delivered.toString(), unitPriceMinor, discountJson(less));
      return {
        productId: normalizedProductId,
        quantity: delivered as Types.Decimal128 | null,
        crateCount: null as number | null,
        loosePieces: null as number | null,
        damagedQuantity: damaged,
        unitPriceMinor,
        less,
        damageCreditMinor: credit,
        grossAmountMinor: amounts.grossAmountMinor as number | null,
        discountAmountMinor: amounts.discountAmountMinor as number | null,
        totalAmountMinor: amounts.totalAmountMinor as number | null,
      };
    } catch (error) { throw invalidInput(error instanceof Error ? error.message : "Invalid line amounts."); }
  });
  if (new Set(items.map(item => item.productId.toLowerCase())).size !== items.length) throw invalidInput("A product can appear only once per supplier.");
  const supplierId = parseRecordId(input.supplierId);
  return {
    supplierId: legacy ? supplierId : supplierId.toLowerCase(),
    supplierInvoiceNumber: String(input.supplierInvoiceNumber ?? "").trim(),
    creditAppliedMinor: money(input.creditAppliedMinor),
    tradeDiscount1Minor: optionalMoney(input.tradeDiscount1Minor),
    tradeDiscount2Minor: optionalMoney(input.tradeDiscount2Minor),
    roundOffMinor: optionalSignedMoney(input.roundOffMinor),
    items,
  };
}

export async function getSupplierCreditBalance(supplierId: string) {
  const account = await SupplierCreditBalance.findById(supplierId);
  return { balanceMinor: account?.balanceMinor ?? 0 };
}

type PurchaseDocument = InstanceType<typeof Purchase>;
type CreditDocument = InstanceType<typeof PurchaseCredit>;
type SupplierPurchaseInput = ReturnType<typeof parseSupplierPurchase>;
type PurchaseSnapshotSource = {
  suppliers?: {
    supplierId: Types.ObjectId;
    supplierName: string;
    supplierInvoiceNumber?: string | null;
    tradeDiscount1Minor?: number | null;
    tradeDiscount2Minor?: number | null;
    roundOffMinor?: number | null;
  }[] | null;
  supplierId?: Types.ObjectId | null;
  supplierName: string;
  supplierInvoiceNumber?: string | null;
  tradeDiscount1TotalMinor?: number | null;
  tradeDiscount2TotalMinor?: number | null;
  roundOffTotalMinor?: number | null;
};
type PurchaseListRow = PurchaseSnapshotSource & {
  _id: Types.ObjectId;
  invoiceNumber: string;
  businessDate: string;
  status: string;
  netTotalMinor: number | null;
  credits: { payableMinor: number }[];
  payments: { allocations: { purchaseId: Types.ObjectId; amountMinor: number }[] }[];
};
type PurchaseDetailLean = PurchaseSnapshotSource & {
  _id: Types.ObjectId;
  invoiceNumber: string;
  businessDate: string;
  status: string;
  currency?: string;
  grossTotalMinor: number | null;
  damageTotalMinor?: number | null;
  discountTotalMinor: number | null;
  tradeDiscount1TotalMinor?: number | null;
  tradeDiscount2TotalMinor?: number | null;
  roundOffTotalMinor?: number | null;
  netTotalMinor: number | null;
  __v?: number;
  items: {
    supplierId?: Types.ObjectId | null;
    productId: Types.ObjectId;
    productName: string;
    unit?: string | null;
    piecesPerCrate?: number | null;
    crateCount?: number | null;
    loosePieces?: number | null;
    quantity: Types.Decimal128;
    damagedQuantity: Types.Decimal128;
    unitPriceMinor: number;
    less?: { type: "none" | "percentage" | "perUnit" | "fixedLine"; percentage?: Types.Decimal128 | null; amountMinor?: number | null } | null;
    damageTreatment?: "reportedOnly" | "credited" | null;
    grossAmountMinor?: number | null;
    damageDeductionMinor?: number | null;
    discountAmountMinor: number | null;
    totalAmountMinor: number | null;
  }[];
};
type CreditLean = {
  supplierId: Types.ObjectId;
  earnedMinor: number;
  appliedMinor: number;
  payableMinor: number;
  balanceAfterMinor: number;
  lines: { productId: Types.ObjectId; creditMinor: number }[];
};
type AuditEntryLean = {
  _id: Types.ObjectId;
  action: "corrected" | "cancelled";
  reason: string;
  previousVersion: number;
  previousSnapshot?: Record<string, unknown>;
  createdAt: Date;
};

function creditTotals(credits: Pick<CreditLean, "earnedMinor" | "appliedMinor" | "payableMinor" | "balanceAfterMinor">[]) {
  return {
    creditEarnedMinor: sumMinorAmounts(credits.map(credit => credit.earnedMinor)),
    creditAppliedMinor: sumMinorAmounts(credits.map(credit => credit.appliedMinor)),
    payableMinor: sumMinorAmounts(credits.map(credit => credit.payableMinor)),
    creditBalanceMinor: sumMinorAmounts(credits.map(credit => credit.balanceAfterMinor)),
  };
}

function supplierSnapshots(purchase: PurchaseSnapshotSource) {
  return purchase.suppliers?.length ? purchase.suppliers.map(supplier => ({
    supplierId: supplier.supplierId.toString(),
    supplierName: supplier.supplierName,
    supplierInvoiceNumber: supplier.supplierInvoiceNumber ?? null,
    tradeDiscount1Minor: supplier.tradeDiscount1Minor ?? 0,
    tradeDiscount2Minor: supplier.tradeDiscount2Minor ?? 0,
    roundOffMinor: supplier.roundOffMinor ?? 0,
  })) : [{
    supplierId: purchase.supplierId?.toString() ?? null,
    supplierName: purchase.supplierName,
    supplierInvoiceNumber: purchase.supplierInvoiceNumber ?? null,
    tradeDiscount1Minor: purchase.tradeDiscount1TotalMinor ?? 0,
    tradeDiscount2Minor: purchase.tradeDiscount2TotalMinor ?? 0,
    roundOffMinor: purchase.roundOffTotalMinor ?? 0,
  }];
}

type PurchasePaymentLean = {
  _id: Types.ObjectId;
  receiptNumber: string;
  businessDate: string;
  supplierId?: Types.ObjectId | null;
  supplierName?: string | null;
  amountMinor: number;
  allocations: { purchaseId: Types.ObjectId; amountMinor: number }[];
};

function sumAllocatedMinor(
  payments: readonly { allocations: readonly { purchaseId: Types.ObjectId; amountMinor: number }[] }[],
  purchaseId: Types.ObjectId,
) {
  const amounts: number[] = [];
  for (const payment of payments) {
    for (const allocation of payment.allocations) {
      if (allocation.purchaseId.equals(purchaseId)) amounts.push(allocation.amountMinor);
    }
  }
  return sumMinorAmounts(amounts);
}

function serializeAudit(entries: AuditEntryLean[]) {
  return entries.map(entry => ({
    id: entry._id.toString(),
    action: entry.action,
    reason: entry.reason,
    previousVersion: entry.previousVersion,
    createdAt: entry.createdAt.toISOString(),
  }));
}

export function buildPurchaseListFilter(options: Omit<PurchaseListOptions, "page" | "limit">) {
  const clauses: Record<string, unknown>[] = [];
  if (options.status !== "all") clauses.push({ status: options.status });
  if (options.businessDate) {
    clauses.push({ businessDate: options.businessDate });
  } else if (options.startDate || options.endDate) {
    const range: Record<string, string> = {};
    if (options.startDate) range.$gte = options.startDate;
    if (options.endDate) range.$lte = options.endDate;
    clauses.push({ businessDate: range });
  }
  if (options.supplierId) {
    const oid = new Types.ObjectId(options.supplierId);
    clauses.push({ $or: [{ supplierId: oid }, { "suppliers.supplierId": oid }] });
  }
  if (options.productId) {
    clauses.push({ "items.productId": new Types.ObjectId(options.productId) });
  }
  if (options.invoiceNumber) {
    const pattern = new RegExp(escapeRegex(options.invoiceNumber), "i");
    clauses.push({
      $or: [
        { invoiceNumber: pattern },
        { supplierInvoiceNumber: pattern },
        { "suppliers.supplierInvoiceNumber": pattern },
      ],
    });
  }
  if (!clauses.length) return {};
  return clauses.length === 1 ? clauses[0] : { $and: clauses };
}

export async function listPurchases(pageOrOptions: number | PurchaseListOptions, maybeLimit?: number) {
  const options: PurchaseListOptions = typeof pageOrOptions === "number"
    ? { page: pageOrOptions, limit: maybeLimit ?? 20, status: "all" }
    : pageOrOptions;
  const filter = buildPurchaseListFilter(options);

  const [purchases, total] = await Promise.all([
    Purchase.aggregate<PurchaseListRow>([
      ...(Object.keys(filter).length ? [{ $match: filter }] : []),
      { $sort: { businessDate: -1, createdAt: -1, _id: -1 } },
      { $skip: (options.page - 1) * options.limit },
      { $limit: options.limit },
      {
        $lookup: {
          from: PurchaseCredit.collection.name,
          localField: "_id",
          foreignField: "purchaseId",
          as: "credits",
        },
      },
      {
        $lookup: {
          from: Payment.collection.name,
          localField: "_id",
          foreignField: "allocations.purchaseId",
          pipeline: [
            { $match: { status: "recorded" } },
            { $project: { _id: 0, allocations: 1 } },
          ],
          as: "payments",
        },
      },
      {
        $project: {
          invoiceNumber: 1,
          supplierInvoiceNumber: 1,
          businessDate: 1,
          supplierName: 1,
          supplierId: 1,
          suppliers: 1,
          status: 1,
          netTotalMinor: 1,
          "credits.payableMinor": 1,
          payments: 1,
        },
      },
    ]),
    Purchase.countDocuments(filter),
  ]);
  return { data: purchases.map(purchase => {
    const payableMinor = purchase.credits.length ? sumMinorAmounts(purchase.credits.map(credit => credit.payableMinor)) : purchase.netTotalMinor;
    const paidMinor = sumAllocatedMinor(purchase.payments, purchase._id);
    const outstandingMinor = payableMinor === null ? null : computeOutstandingMinor(payableMinor, paidMinor);
    return {
      id: purchase._id.toString(), invoiceNumber: purchase.invoiceNumber, supplierInvoiceNumber: purchase.supplierInvoiceNumber ?? null,
      businessDate: purchase.businessDate, supplierName: purchase.supplierName,
      supplierCount: supplierSnapshots(purchase).length, status: purchase.status, netTotalMinor: purchase.netTotalMinor,
      payableMinor, paidMinor, outstandingMinor,
    };
  }), pagination: { page: options.page, limit: options.limit, total, totalPages: Math.ceil(total / options.limit) } };
}

export async function getPurchase(id: string) {
  const purchaseId = new Types.ObjectId(id);
  const [purchase, credits, recordedPayments, auditEntries] = await Promise.all([
    Purchase.findById(purchaseId).lean<PurchaseDetailLean>(),
    PurchaseCredit.find({ purchaseId }).lean<CreditLean[]>(),
    Payment.find({ status: "recorded", "allocations.purchaseId": purchaseId })
      .sort({ businessDate: -1, createdAt: -1, _id: -1 })
      .lean<PurchasePaymentLean[]>(),
    AuditLog.find({ entityType: "purchase", entityId: purchaseId })
      .sort({ createdAt: -1, _id: -1 })
      .select({ action: 1, reason: 1, previousVersion: 1, createdAt: 1 })
      .lean<AuditEntryLean[]>(),
  ]);
  if (!purchase) throw new ApiError(404, "NOT_FOUND", "Purchase invoice not found.");
  return serializePurchase(purchase, credits, recordedPayments, auditEntries);
}

export async function getPurchaseByRequest(key: string) {
  const record = await Purchase.findOne({ idempotencyKey: key }).select("_id").lean<{ _id: Types.ObjectId }>();
  if (!record) throw new ApiError(404, "NOT_FOUND", "Purchase invoice not found.");
  return getPurchase(record._id.toString());
}

function serializePurchase(
  purchase: PurchaseDetailLean,
  credits: CreditLean[],
  recordedPayments: PurchasePaymentLean[],
  auditEntries: AuditEntryLean[] = [],
) {
  const purchaseId = purchase._id;
  const suppliers = supplierSnapshots(purchase).map(supplier => {
    const credit = credits.find(item => item.supplierId.toString() === supplier.supplierId);
    const items = purchase.items.filter(line => !purchase.suppliers?.length || line.supplierId?.toString() === supplier.supplierId)
      .map(line => ({ supplierId: supplier.supplierId, productId: line.productId.toString(), productName: line.productName, unit: line.unit ?? null,
        piecesPerCrate: line.piecesPerCrate ?? null, crateCount: line.crateCount ?? null, loosePieces: line.loosePieces ?? null,
        quantity: line.quantity.toString(), damagedQuantity: line.damagedQuantity.toString(), unitPriceMinor: line.unitPriceMinor,
        less: line.less
          ? { type: line.less.type, percentage: line.less.percentage?.toString() ?? null, amountMinor: line.less.amountMinor ?? null }
          : null,
        damageTreatment: line.damageTreatment ?? null,
        grossAmountMinor: line.grossAmountMinor ?? null,
        damageDeductionMinor: line.damageDeductionMinor ?? null,
        discountAmountMinor: line.discountAmountMinor, totalAmountMinor: line.totalAmountMinor,
        damageCreditMinor: credit?.lines.find(item => item.productId.equals(line.productId))?.creditMinor ?? 0 }));
    const lineNetTotalMinor = items.some(line => line.totalAmountMinor == null) ? null : sumMinorAmounts(items.map(line => line.totalAmountMinor!));
    const netTotalMinor = lineNetTotalMinor === null
      ? null
      : calculateSupplierInvoiceTotals(
        lineNetTotalMinor,
        supplier.tradeDiscount1Minor,
        supplier.tradeDiscount2Minor,
        supplier.roundOffMinor,
      ).netTotalMinor;
    const payableMinor = credit?.payableMinor ?? netTotalMinor;
    const supplierPayments = recordedPayments.filter(payment => payment.supplierId?.toString() === supplier.supplierId);
    const paidMinor = sumAllocatedMinor(supplierPayments, purchaseId);
    const outstandingMinor = payableMinor === null ? null : computeOutstandingMinor(payableMinor, paidMinor);
    return { ...supplier, items, netTotalMinor, creditEarnedMinor: credit?.earnedMinor ?? 0, creditAppliedMinor: credit?.appliedMinor ?? 0,
      payableMinor, paidMinor, outstandingMinor, creditBalanceMinor: credit?.balanceAfterMinor ?? null };
  });
  const totals = creditTotals(credits);
  const payableMinor = credits.length ? totals.payableMinor : purchase.netTotalMinor;
  const paidMinor = sumAllocatedMinor(recordedPayments, purchaseId);
  const outstandingMinor = payableMinor === null ? null : computeOutstandingMinor(payableMinor, paidMinor);
  const payments = recordedPayments.map(payment => ({
    id: payment._id.toString(),
    receiptNumber: payment.receiptNumber,
    businessDate: payment.businessDate,
    supplierId: payment.supplierId?.toString() ?? null,
    supplierName: payment.supplierName ?? null,
    amountMinor: payment.amountMinor,
    allocatedMinor: sumMinorAmounts(payment.allocations.filter(entry => entry.purchaseId.equals(purchaseId)).map(entry => entry.amountMinor)),
  }));
  return {
    id: purchase._id.toString(), invoiceNumber: purchase.invoiceNumber, businessDate: purchase.businessDate, supplierName: purchase.supplierName,
    supplierCount: suppliers.length, supplierInvoiceNumber: purchase.supplierInvoiceNumber ?? null, status: purchase.status,
    grossTotalMinor: purchase.grossTotalMinor, damageTotalMinor: purchase.damageTotalMinor ?? null, discountTotalMinor: purchase.discountTotalMinor,
    tradeDiscount1TotalMinor: purchase.tradeDiscount1TotalMinor ?? 0,
    tradeDiscount2TotalMinor: purchase.tradeDiscount2TotalMinor ?? 0,
    roundOffTotalMinor: purchase.roundOffTotalMinor ?? 0,
    netTotalMinor: purchase.netTotalMinor,
    currency: purchase.currency ?? "INR",
    version: purchase.__v ?? 0,
    payableMinor, paidMinor, outstandingMinor, creditEarnedMinor: totals.creditEarnedMinor,
    creditAppliedMinor: totals.creditAppliedMinor, suppliers, payments, items: suppliers.flatMap(supplier => supplier.items),
    auditLogs: serializeAudit(auditEntries),
  };
}

export async function listReportPurchases(startDate: string, endDate: string) {
  const purchases = await Purchase.find({ businessDate: { $gte: startDate, $lte: endDate } })
    .sort({ businessDate: 1, createdAt: 1, _id: 1 }).lean<PurchaseDetailLean[]>();
  const ids = purchases.filter(purchase => purchase.status === "finalized").map(purchase => purchase._id);
  const [credits, payments] = ids.length ? await Promise.all([
    PurchaseCredit.find({ purchaseId: { $in: ids } }).lean<(CreditLean & { purchaseId: Types.ObjectId })[]>(),
    Payment.find({ status: "recorded", "allocations.purchaseId": { $in: ids } })
      .sort({ businessDate: -1, createdAt: -1, _id: -1 }).lean<PurchasePaymentLean[]>(),
  ]) : [[], []];
  const creditsByPurchase = new Map<string, CreditLean[]>();
  const paymentsByPurchase = new Map<string, PurchasePaymentLean[]>();
  for (const credit of credits) {
    const key = credit.purchaseId.toString();
    const group = creditsByPurchase.get(key) ?? [];
    group.push(credit);
    creditsByPurchase.set(key, group);
  }
  for (const payment of payments) {
    for (const allocation of payment.allocations) {
      const key = allocation.purchaseId.toString();
      const group = paymentsByPurchase.get(key) ?? [];
      group.push(payment);
      paymentsByPurchase.set(key, group);
    }
  }
  return purchases.map(purchase => serializePurchase(purchase,
    creditsByPurchase.get(purchase._id.toString()) ?? [], paymentsByPurchase.get(purchase._id.toString()) ?? []));
}

function formatPurchaseResult(purchase: PurchaseDocument, credits: CreditDocument[]) {
  const suppliers = supplierSnapshots(purchase);
  return { id: purchase.id, invoiceNumber: purchase.invoiceNumber, supplierInvoiceNumber: purchase.supplierInvoiceNumber ?? null,
    businessDate: purchase.businessDate, supplierName: purchase.supplierName,
    grossTotalMinor: purchase.grossTotalMinor, damageTotalMinor: purchase.damageTotalMinor ?? null, discountTotalMinor: purchase.discountTotalMinor,
    tradeDiscount1TotalMinor: purchase.tradeDiscount1TotalMinor ?? 0,
    tradeDiscount2TotalMinor: purchase.tradeDiscount2TotalMinor ?? 0,
    roundOffTotalMinor: purchase.roundOffTotalMinor ?? 0,
    netTotalMinor: purchase.netTotalMinor,
    currency: purchase.currency ?? "INR",
    ...creditTotals(credits), suppliers: suppliers.map(supplier => {
      const credit = credits.find(item => item.supplierId.toString() === supplier.supplierId)!;
      return { ...supplier, payableMinor: credit.payableMinor, creditBalanceMinor: credit.balanceAfterMinor };
    }) };
}

async function existingResult(key: string, fingerprint: string, session?: mongoose.ClientSession) {
  const purchase = await Purchase.findOne({ idempotencyKey: key }).session(session ?? null);
  if (!purchase) return null;
  const credits = await PurchaseCredit.find({ purchaseId: purchase._id }).session(session ?? null);

  if ((purchase.__v ?? 0) > 0 || purchase.status === "cancelled") {
    const earliestAudit = await AuditLog.findOne({ entityType: "purchase", entityId: purchase._id })
      .sort({ previousVersion: 1, createdAt: 1, _id: 1 })
      .session(session ?? null)
      .lean<AuditEntryLean>();
    const snapshot = earliestAudit?.previousSnapshot;
    const origCredits = Array.isArray(snapshot?.purchaseCredits)
      ? (snapshot.purchaseCredits as { requestFingerprint?: unknown }[])
      : null;
    if (
      !earliestAudit ||
      earliestAudit.previousVersion !== 0 ||
      !origCredits?.length ||
      origCredits.some(credit => credit.requestFingerprint !== fingerprint)
    ) {
      throw new ApiError(409, "CONFLICT", "This purchase request ID has already been used.");
    }
    return formatPurchaseResult(purchase, credits);
  }

  const suppliers = supplierSnapshots(purchase);
  if (credits.length !== suppliers.length || credits.some(credit => credit.requestFingerprint !== fingerprint) ||
    suppliers.some(supplier => !credits.some(credit => credit.supplierId.toString() === supplier.supplierId))) {
    throw new ApiError(409, "CONFLICT", "This purchase request ID has already been used.");
  }
  return formatPurchaseResult(purchase, credits);
}

function makeFingerprint(input: ReturnType<typeof parsePurchaseInput>) {
  const suppliers = input.suppliers.map(supplier => {
    const adjustments = {
      ...(supplier.tradeDiscount1Minor ? { tradeDiscount1Minor: supplier.tradeDiscount1Minor } : {}),
      ...(supplier.tradeDiscount2Minor ? { tradeDiscount2Minor: supplier.tradeDiscount2Minor } : {}),
      ...(supplier.roundOffMinor ? { roundOffMinor: supplier.roundOffMinor } : {}),
    };
    const { tradeDiscount1Minor: _td1, tradeDiscount2Minor: _td2, roundOffMinor: _ro, ...baseSupplier } = supplier;
    return { ...baseSupplier, ...adjustments, items: supplier.items.map(line => {
      const base = { ...line,
        quantity: line.quantity?.toString() ?? null, damagedQuantity: line.damagedQuantity.toString(), less: discountJson(line.less) };
      if (line.crateCount === null) {
        const { crateCount: _crateCount, loosePieces: _loosePieces, ...legacyLine } = base;
        return legacyLine;
      }
      return base;
    }) };
  });
  // Existing single-supplier requests must retain their original idempotency fingerprint.
  const first = suppliers[0];
  const body = input.legacy ? { businessDate: input.businessDate, supplierId: first.supplierId,
    supplierInvoiceNumber: first.supplierInvoiceNumber, idempotencyKey: input.idempotencyKey,
    creditAppliedMinor: first.creditAppliedMinor,
    ...(first.tradeDiscount1Minor ? { tradeDiscount1Minor: first.tradeDiscount1Minor } : {}),
    ...(first.tradeDiscount2Minor ? { tradeDiscount2Minor: first.tradeDiscount2Minor } : {}),
    ...(first.roundOffMinor ? { roundOffMinor: first.roundOffMinor } : {}),
    items: first.items }
    : { businessDate: input.businessDate, idempotencyKey: input.idempotencyKey,
      ...(input.supplierInvoiceNumber ? { supplierInvoiceNumber: input.supplierInvoiceNumber } : {}), suppliers };
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

type BalanceWriteOp =
  | { insertOne: { document: { _id: Types.ObjectId; balanceMinor: number; createdAt: Date; updatedAt: Date; __v: number } } }
  | { updateOne: { filter: { _id: Types.ObjectId }; update: { $set: { balanceMinor: number; updatedAt: Date }; $inc: { __v: number } } } };

function buildPurchaseLine(
  productId: Types.ObjectId,
  productName: string,
  unit: string | null | undefined,
  piecesPerCrate: number | null | undefined,
  line: SupplierPurchaseInput["items"][number],
) {
  if (line.crateCount !== null) {
    if (piecesPerCrate == null) {
      throw invalidInput(`${productName} is not configured as a crate product.`);
    }
    const totalPieces =
      BigInt(line.crateCount) * BigInt(piecesPerCrate) + BigInt(line.loosePieces ?? 0);
    if (totalPieces <= 0n) {
      throw invalidInput(`Enter at least one crate or loose piece for ${productName}.`);
    }
    const delivered = Types.Decimal128.fromString(totalPieces.toString());
    if (
      line.quantity !== null &&
      !decimalsAddTo(delivered, Types.Decimal128.fromString("0"), line.quantity)
    ) {
      throw invalidInput(
        `Submitted quantity for ${productName} does not match crates × pieces per crate + loose pieces.`,
      );
    }
    if (!decimalAtMost(line.damagedQuantity, delivered)) {
      throw invalidInput(`Damaged pieces cannot exceed total pieces received (${totalPieces.toString()} pcs) for ${productName}.`);
    }
    let amounts: ReturnType<typeof calculatePurchaseLine>;
    try {
      amounts = calculatePurchaseLine(delivered.toString(), line.unitPriceMinor, discountJson(line.less));
    } catch (error) {
      throw invalidInput(error instanceof Error ? error.message : "Invalid line amounts.");
    }
    return {
      productId,
      productName,
      ...(unit ? { unit } : {}),
      piecesPerCrate,
      crateCount: line.crateCount,
      loosePieces: line.loosePieces ?? 0,
      unitPriceMinor: line.unitPriceMinor,
      quantity: delivered,
      damagedQuantity: line.damagedQuantity,
      less: line.less,
      damageTreatment: "reportedOnly" as const,
      grossAmountMinor: amounts.grossAmountMinor,
      damageDeductionMinor: 0,
      discountAmountMinor: amounts.discountAmountMinor,
      totalAmountMinor: amounts.totalAmountMinor,
    };
  }
  if (piecesPerCrate != null) {
    throw invalidInput(`Enter crates and loose pieces for ${productName}.`);
  }
  return {
    productId,
    productName,
    ...(unit ? { unit } : {}),
    unitPriceMinor: line.unitPriceMinor,
    quantity: line.quantity!,
    damagedQuantity: line.damagedQuantity,
    less: line.less,
    damageTreatment: "reportedOnly" as const,
    grossAmountMinor: line.grossAmountMinor!,
    damageDeductionMinor: 0,
    discountAmountMinor: line.discountAmountMinor!,
    totalAmountMinor: line.totalAmountMinor!,
  };
}

async function prepareSuppliers(inputs: SupplierPurchaseInput[], session: mongoose.ClientSession) {
  const supplierIds = inputs.map(group => group.supplierId.toLowerCase());
  const productIds = [...new Set(inputs.flatMap(group => group.items.map(line => line.productId.toLowerCase())))];

  // Keep transaction operations sequential per session while batching lookups across suppliers.
  const suppliers = await Supplier.find({ _id: { $in: supplierIds } }).session(session);
  const products = await Product.find({ _id: { $in: productIds }, active: true }).session(session);
  const prices = await SupplierProduct.find({ supplierId: { $in: supplierIds }, productId: { $in: productIds }, active: true }).session(session);
  const accounts = await SupplierCreditBalance.find({ _id: { $in: supplierIds } }).session(session);

  const supplierMap = new Map(suppliers.map(supplier => [supplier.id, supplier]));
  const productMap = new Map(products.map(product => [product.id, product]));
  const priceKeys = new Set(prices.map(price => `${price.supplierId.toString()}:${price.productId.toString()}`));
  const accountMap = new Map(accounts.map(account => [account.id, account]));
  const balanceOps: BalanceWriteOp[] = [];
  const now = new Date();

  const groups = inputs.map(input => {
    const supplierKey = input.supplierId.toLowerCase();
    const supplier = supplierMap.get(supplierKey);
    if (!supplier?.active) throw invalidInput("Choose an active supplier.");
    for (const line of input.items) {
      const productKey = line.productId.toLowerCase();
      if (!productMap.has(productKey) || !priceKeys.has(`${supplierKey}:${productKey}`)) {
        throw invalidInput(`Every product must have active pricing for ${supplier.name}.`);
      }
      if (productMap.get(productKey)!.currency !== "INR") throw invalidInput("Purchase currency must be INR.");
    }
    const lines = input.items.map(line => {
      const product = productMap.get(line.productId.toLowerCase())!;
      // Allow legacy non-crate API callers to pass quantity directly when creating.
      if (line.crateCount === null && product.piecesPerCrate != null) {
        return {
          productId: product._id,
          productName: product.name,
          unit: product.unit,
          unitPriceMinor: line.unitPriceMinor,
          quantity: line.quantity!,
          damagedQuantity: line.damagedQuantity,
          less: line.less,
          damageTreatment: "reportedOnly" as const,
          grossAmountMinor: line.grossAmountMinor!,
          damageDeductionMinor: 0,
          discountAmountMinor: line.discountAmountMinor!,
          totalAmountMinor: line.totalAmountMinor!,
        };
      }
      return buildPurchaseLine(product._id, product.name, product.unit, product.piecesPerCrate, line);
    });
    const gross = sumMinorAmounts(lines.map(line => line.grossAmountMinor));
    const discount = sumMinorAmounts(lines.map(line => line.discountAmountMinor));
    const lineNet = sumMinorAmounts(lines.map(line => line.totalAmountMinor));
    let adjusted: ReturnType<typeof calculateSupplierInvoiceTotals>;
    try {
      adjusted = calculateSupplierInvoiceTotals(
        lineNet,
        input.tradeDiscount1Minor,
        input.tradeDiscount2Minor,
        input.roundOffMinor,
      );
    } catch (error) {
      throw invalidInput(error instanceof Error ? error.message : `Invalid invoice adjustments for ${supplier.name}.`);
    }
    const net = adjusted.netTotalMinor;
    const earned = sumMinorAmounts(input.items.map(line => line.damageCreditMinor));
    const account = accountMap.get(supplierKey);
    const prior = account?.balanceMinor ?? 0;
    if (input.creditAppliedMinor > prior || input.creditAppliedMinor > net) {
      throw invalidInput(`Applied credit exceeds the available prior balance or invoice amount for ${supplier.name}.`);
    }
    const balance = sumMinorAmounts([prior - input.creditAppliedMinor, earned]);
    if (!account) {
      balanceOps.push({ insertOne: { document: { _id: supplier._id, balanceMinor: balance, createdAt: now, updatedAt: now, __v: 0 } } });
    } else if (balance !== prior) {
      balanceOps.push({ updateOne: { filter: { _id: supplier._id }, update: { $set: { balanceMinor: balance, updatedAt: now }, $inc: { __v: 1 } } } });
    }
    return { supplier: {
      supplierId: supplier._id,
      supplierName: supplier.name,
      supplierInvoiceNumber: input.supplierInvoiceNumber || undefined,
      tradeDiscount1Minor: adjusted.tradeDiscount1Minor,
      tradeDiscount2Minor: adjusted.tradeDiscount2Minor,
      roundOffMinor: adjusted.roundOffMinor,
    },
      lines, gross, discount,
      tradeDiscount1Minor: adjusted.tradeDiscount1Minor,
      tradeDiscount2Minor: adjusted.tradeDiscount2Minor,
      roundOffMinor: adjusted.roundOffMinor,
      net, credit: { supplierId: supplier._id, earnedMinor: earned, appliedMinor: input.creditAppliedMinor,
        payableMinor: net - input.creditAppliedMinor, balanceAfterMinor: balance,
        lines: input.items.map(line => ({ productId: line.productId, creditMinor: line.damageCreditMinor })) } };
  });

  if (balanceOps.length) await SupplierCreditBalance.bulkWrite(balanceOps, { session });
  return groups;
}

export async function savePurchase(input: ReturnType<typeof parsePurchaseInput>) {
  const fingerprint = makeFingerprint(input);
  const previous = await existingResult(input.idempotencyKey, fingerprint);
  if (previous) return previous;

  try {
    return await mongoose.connection.transaction(async session => {
      const existing = await existingResult(input.idempotencyKey, fingerprint, session);
      if (existing) return existing;
      const groups = await prepareSuppliers(input.suppliers, session);
      const counter = await Counter.findOneAndUpdate({ _id: "purchaseInvoice" }, { $inc: { sequence: 1 } }, { upsert: true, returnDocument: "after", session });
      const invoiceRef = input.legacy ? groups[0].supplier.supplierInvoiceNumber : (input.supplierInvoiceNumber || undefined);
      const [purchase] = await Purchase.create([{ businessDate: input.businessDate, invoiceNumber: `PUR-${String(counter!.sequence).padStart(6, "0")}`,
        idempotencyKey: input.idempotencyKey, supplierName: groups.map(group => group.supplier.supplierName).join(", "),
        ...(groups.length === 1 ? { supplierId: groups[0].supplier.supplierId } : {}),
        ...(invoiceRef ? { supplierInvoiceNumber: invoiceRef } : {}),
        ...(input.legacy ? {} : { suppliers: groups.map(group => group.supplier) }),
        items: groups.flatMap(group => group.lines.map(line => input.legacy ? line : { ...line, supplierId: group.supplier.supplierId })),
        grossTotalMinor: sumMinorAmounts(groups.map(group => group.gross)), damageTotalMinor: 0,
        discountTotalMinor: sumMinorAmounts(groups.map(group => group.discount)),
        tradeDiscount1TotalMinor: sumMinorAmounts(groups.map(group => group.tradeDiscount1Minor)),
        tradeDiscount2TotalMinor: sumMinorAmounts(groups.map(group => group.tradeDiscount2Minor)),
        roundOffTotalMinor: sumSignedMinorAmounts(groups.map(group => group.roundOffMinor)),
        netTotalMinor: sumMinorAmounts(groups.map(group => group.net)), status: "finalized" }], { session });
      const credits = await PurchaseCredit.create(groups.map(group => ({ ...group.credit, purchaseId: purchase._id, requestFingerprint: fingerprint })), { session, ordered: true });
      return formatPurchaseResult(purchase, credits);
    });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      const existing = await existingResult(input.idempotencyKey, fingerprint);
      if (existing) return existing;
    }
    throw error;
  }
}

export async function editPurchase(id: string, input: PurchaseEditInput) {
  const purchaseObjectId = new Types.ObjectId(id);

  return mongoose.connection.transaction(async session => {
    const purchase = await Purchase.findById(purchaseObjectId).session(session);
    if (!purchase) throw new ApiError(404, "NOT_FOUND", "Purchase invoice not found.");
    if (purchase.status === "cancelled") {
      throw new ApiError(409, "CONFLICT", "Cancelled purchase invoices cannot be edited.");
    }
    if (purchase.status !== "finalized") {
      throw new ApiError(409, "CONFLICT", "Only finalized purchase invoices can be edited.");
    }
    if ((purchase.__v ?? 0) !== input.version) {
      throw new ApiError(409, "CONFLICT", "This purchase invoice changed. Refresh it and try again.");
    }
    if (!input.reason) {
      throw invalidInput("Enter a reason for editing this finalized purchase invoice.");
    }

    const existingCredits = await PurchaseCredit.find({ purchaseId: purchase._id }).session(session);
    const recordedPayments = await Payment.find({
      status: "recorded",
      "allocations.purchaseId": purchase._id,
    }).sort({ businessDate: -1, createdAt: -1, _id: -1 }).session(session).lean<PurchasePaymentLean[]>();

    const existingSnapshots = supplierSnapshots(purchase);
    const existingSupplierMap = new Map(
      existingSnapshots
        .filter(supplier => supplier.supplierId !== null)
        .map(supplier => [supplier.supplierId!.toLowerCase(), supplier]),
    );
    const existingCreditMap = new Map(existingCredits.map(credit => [credit.supplierId.toString().toLowerCase(), credit]));
    const existingLineMap = new Map<string, {
      productId: Types.ObjectId;
      productName: string;
      unit?: string | null;
      piecesPerCrate?: number | null;
    }>();
    for (const line of purchase.items) {
      const ownerId = (line.supplierId ?? purchase.supplierId)?.toString().toLowerCase();
      if (!ownerId) continue;
      existingLineMap.set(`${ownerId}:${line.productId.toString().toLowerCase()}`, {
        productId: line.productId,
        productName: line.productName,
        unit: line.unit ?? null,
        piecesPerCrate: line.piecesPerCrate ?? null,
      });
    }

    const paidBySupplier = new Map<string, number>();
    for (const payment of recordedPayments) {
      const supplierKey = payment.supplierId?.toString().toLowerCase();
      if (!supplierKey) continue;
      const added = sumMinorAmounts(
        payment.allocations
          .filter(entry => entry.purchaseId.equals(purchase._id))
          .map(entry => entry.amountMinor),
      );
      paidBySupplier.set(supplierKey, sumMinorAmounts([paidBySupplier.get(supplierKey) ?? 0, added]));
    }

    const newSupplierIds = input.suppliers
      .map(group => group.supplierId.toLowerCase())
      .filter(supplierId => !existingSupplierMap.has(supplierId));
    const addedLinePairs: { supplierId: string; productId: string }[] = [];
    for (const group of input.suppliers) {
      for (const line of group.items) {
        const key = `${group.supplierId.toLowerCase()}:${line.productId.toLowerCase()}`;
        if (!existingLineMap.has(key)) {
          addedLinePairs.push({ supplierId: group.supplierId.toLowerCase(), productId: line.productId.toLowerCase() });
        }
      }
    }

    const affectedSupplierIds = [...new Set([
      ...existingSupplierMap.keys(),
      ...input.suppliers.map(group => group.supplierId.toLowerCase()),
    ])];
    const addedProductIds = [...new Set(addedLinePairs.map(pair => pair.productId))];

    // Keep session operations strictly sequential inside the transaction.
    const addedSuppliers = newSupplierIds.length
      ? await Supplier.find({ _id: { $in: newSupplierIds } }).session(session)
      : [];
    const addedProducts = addedProductIds.length
      ? await Product.find({ _id: { $in: addedProductIds }, active: true }).session(session)
      : [];
    const addedPrices = addedLinePairs.length
      ? await SupplierProduct.find({
        supplierId: { $in: [...new Set(addedLinePairs.map(pair => pair.supplierId))] },
        productId: { $in: addedProductIds },
        active: true,
      }).session(session)
      : [];
    const accounts = await SupplierCreditBalance.find({ _id: { $in: affectedSupplierIds } }).session(session);

    const addedSupplierMap = new Map(addedSuppliers.map(supplier => [supplier.id.toLowerCase(), supplier]));
    const addedProductMap = new Map(addedProducts.map(product => [product.id.toLowerCase(), product]));
    const addedPriceKeys = new Set(addedPrices.map(price => `${price.supplierId.toString().toLowerCase()}:${price.productId.toString().toLowerCase()}`));
    const accountMap = new Map(accounts.map(account => [account.id.toLowerCase(), account]));

    const nextSupplierIds = new Set(input.suppliers.map(group => group.supplierId.toLowerCase()));
    const balanceOps: BalanceWriteOp[] = [];
    const now = new Date();

    // Check removed suppliers for recorded payments and credit shortfalls.
    for (const [supplierKey, snapshot] of existingSupplierMap) {
      if (nextSupplierIds.has(supplierKey)) continue;
      const paid = paidBySupplier.get(supplierKey) ?? 0;
      if (paid > 0) {
        throw new ApiError(
          409,
          "CONFLICT",
          `Cannot remove ${snapshot.supplierName} because ₹${(paid / 100).toFixed(2)} has already been paid against this invoice.`,
        );
      }
      const oldCredit = existingCreditMap.get(supplierKey);
      if (oldCredit) {
        const account = accountMap.get(supplierKey);
        const currentBalance = account?.balanceMinor ?? 0;
        const nextBalance = BigInt(currentBalance) - BigInt(oldCredit.earnedMinor) + BigInt(oldCredit.appliedMinor);
        if (nextBalance < 0n) {
          throw new ApiError(
            409,
            "CONFLICT",
            `Cannot remove ${snapshot.supplierName} because ₹${(Number(-nextBalance) / 100).toFixed(2)} of damage credit earned on this invoice has already been used.`,
          );
        }
        if (Number(nextBalance) !== currentBalance) {
          balanceOps.push({
            updateOne: {
              filter: { _id: oldCredit.supplierId },
              update: { $set: { balanceMinor: Number(nextBalance), updatedAt: now }, $inc: { __v: 1 } },
            },
          });
        }
      }
    }

    const editFingerprint = createHash("sha256")
      .update(JSON.stringify({ purchaseId: purchase.id, version: input.version, reason: input.reason, at: now.toISOString() }))
      .digest("hex");

    const groups = input.suppliers.map(group => {
      const supplierKey = group.supplierId.toLowerCase();
      const existingSupplier = existingSupplierMap.get(supplierKey);
      let supplierObjectId: Types.ObjectId;
      let supplierName: string;

      if (existingSupplier) {
        supplierObjectId = new Types.ObjectId(existingSupplier.supplierId!);
        supplierName = existingSupplier.supplierName;
      } else {
        const addedSupplier = addedSupplierMap.get(supplierKey);
        if (!addedSupplier?.active) throw invalidInput("Choose an active supplier.");
        supplierObjectId = addedSupplier._id;
        supplierName = addedSupplier.name;
      }

      const lines = group.items.map(line => {
        const pairKey = `${supplierKey}:${line.productId.toLowerCase()}`;
        const existingLine = existingLineMap.get(pairKey);
        if (existingLine) {
          return {
            ...buildPurchaseLine(existingLine.productId, existingLine.productName, existingLine.unit, existingLine.piecesPerCrate, line),
            supplierId: supplierObjectId,
          };
        }
        const addedProduct = addedProductMap.get(line.productId.toLowerCase());
        if (!addedProduct || !addedPriceKeys.has(pairKey)) {
          throw invalidInput(`Newly added products must have active pricing for ${supplierName}.`);
        }
        if (addedProduct.currency !== "INR") throw invalidInput("Purchase currency must be INR.");
        return {
          ...buildPurchaseLine(addedProduct._id, addedProduct.name, addedProduct.unit, addedProduct.piecesPerCrate, line),
          supplierId: supplierObjectId,
        };
      });

      const gross = sumMinorAmounts(lines.map(line => line.grossAmountMinor));
      const discount = sumMinorAmounts(lines.map(line => line.discountAmountMinor));
      const lineNet = sumMinorAmounts(lines.map(line => line.totalAmountMinor));
      let adjusted: ReturnType<typeof calculateSupplierInvoiceTotals>;
      try {
        adjusted = calculateSupplierInvoiceTotals(
          lineNet,
          group.tradeDiscount1Minor,
          group.tradeDiscount2Minor,
          group.roundOffMinor,
        );
      } catch (error) {
        throw invalidInput(error instanceof Error ? error.message : `Invalid invoice adjustments for ${supplierName}.`);
      }
      const net = adjusted.netTotalMinor;
      const earned = sumMinorAmounts(group.items.map(line => line.damageCreditMinor));
      if (group.creditAppliedMinor > net) {
        throw invalidInput(`Applied credit exceeds the invoice amount for ${supplierName}.`);
      }
      const payable = net - group.creditAppliedMinor;
      const paid = paidBySupplier.get(supplierKey) ?? 0;
      if (payable < paid) {
        throw new ApiError(
          409,
          "CONFLICT",
          `Payable amount for ${supplierName} cannot be less than ₹${(paid / 100).toFixed(2)} already paid against this invoice.`,
        );
      }

      const oldCredit = existingCreditMap.get(supplierKey);
      const oldEarned = oldCredit?.earnedMinor ?? 0;
      const oldApplied = oldCredit?.appliedMinor ?? 0;
      const account = accountMap.get(supplierKey);
      const currentBalance = account?.balanceMinor ?? 0;
      const nextBalanceBigInt =
        BigInt(currentBalance) - BigInt(oldEarned) + BigInt(oldApplied) + BigInt(earned) - BigInt(group.creditAppliedMinor);
      if (nextBalanceBigInt < 0n) {
        const shortfallMinor = Number(-nextBalanceBigInt);
        throw new ApiError(
          409,
          "CONFLICT",
          `Cannot save this change for ${supplierName} because ₹${(shortfallMinor / 100).toFixed(2)} of damage credit earned on this invoice has already been applied elsewhere.`,
        );
      }
      const availablePriorBigInt = BigInt(currentBalance) + BigInt(oldApplied) - BigInt(oldEarned);
      if (group.creditAppliedMinor > oldApplied && BigInt(group.creditAppliedMinor) > availablePriorBigInt) {
        throw invalidInput(`Applied credit exceeds the available prior balance for ${supplierName}.`);
      }
      const nextBalance = Number(nextBalanceBigInt);
      if (!Number.isSafeInteger(nextBalance)) {
        throw invalidInput("Credit balance exceeds supported monetary range.");
      }

      if (!account) {
        balanceOps.push({
          insertOne: {
            document: { _id: supplierObjectId, balanceMinor: nextBalance, createdAt: now, updatedAt: now, __v: 0 },
          },
        });
      } else if (nextBalance !== currentBalance) {
        balanceOps.push({
          updateOne: {
            filter: { _id: supplierObjectId },
            update: { $set: { balanceMinor: nextBalance, updatedAt: now }, $inc: { __v: 1 } },
          },
        });
      }

      return {
        supplierKey,
        supplier: {
          supplierId: supplierObjectId,
          supplierName,
          supplierInvoiceNumber: group.supplierInvoiceNumber || existingSupplier?.supplierInvoiceNumber || undefined,
          tradeDiscount1Minor: adjusted.tradeDiscount1Minor,
          tradeDiscount2Minor: adjusted.tradeDiscount2Minor,
          roundOffMinor: adjusted.roundOffMinor,
        },
        lines,
        gross,
        discount,
        tradeDiscount1Minor: adjusted.tradeDiscount1Minor,
        tradeDiscount2Minor: adjusted.tradeDiscount2Minor,
        roundOffMinor: adjusted.roundOffMinor,
        net,
        earned,
        applied: group.creditAppliedMinor,
        payable,
        balanceAfter: nextBalance,
        creditLines: group.items.map(line => ({ productId: new Types.ObjectId(line.productId), creditMinor: line.damageCreditMinor })),
        oldCredit,
      };
    });

    const previousSnapshot = {
      ...purchase.toObject(),
      purchaseCredits: existingCredits.map(credit => credit.toObject()),
    };
    const previousVersion = purchase.__v ?? 0;

    if (balanceOps.length) await SupplierCreditBalance.bulkWrite(balanceOps, { session });

    // Update, insert, or remove PurchaseCredit rows to match the edited suppliers.
    const keptCredits: CreditDocument[] = [];
    for (const oldCredit of existingCredits) {
      if (!nextSupplierIds.has(oldCredit.supplierId.toString().toLowerCase())) {
        await PurchaseCredit.deleteOne({ _id: oldCredit._id }, { session });
      }
    }
    for (const group of groups) {
      if (group.oldCredit) {
        group.oldCredit.earnedMinor = group.earned;
        group.oldCredit.appliedMinor = group.applied;
        group.oldCredit.payableMinor = group.payable;
        group.oldCredit.balanceAfterMinor = group.balanceAfter;
        group.oldCredit.set("lines", group.creditLines);
        await group.oldCredit.save({ session });
        keptCredits.push(group.oldCredit);
      } else {
        const [createdCredit] = await PurchaseCredit.create(
          [{
            purchaseId: purchase._id,
            supplierId: group.supplier.supplierId,
            requestFingerprint: editFingerprint,
            earnedMinor: group.earned,
            appliedMinor: group.applied,
            payableMinor: group.payable,
            balanceAfterMinor: group.balanceAfter,
            lines: group.creditLines,
          }],
          { session },
        );
        keptCredits.push(createdCredit);
      }
    }

    purchase.businessDate = input.businessDate;
    purchase.supplierName = groups.map(group => group.supplier.supplierName).join(", ");
    if (input.supplierInvoiceNumber) purchase.supplierInvoiceNumber = input.supplierInvoiceNumber;
    else purchase.set("supplierInvoiceNumber", undefined);

    if (groups.length === 1) {
      purchase.supplierId = groups[0].supplier.supplierId;
    } else {
      purchase.set("supplierId", undefined);
    }
    purchase.set("suppliers", groups.map(group => group.supplier));
    purchase.set("items", groups.flatMap(group => group.lines));
    purchase.grossTotalMinor = sumMinorAmounts(groups.map(group => group.gross));
    purchase.damageTotalMinor = 0;
    purchase.discountTotalMinor = sumMinorAmounts(groups.map(group => group.discount));
    purchase.tradeDiscount1TotalMinor = sumMinorAmounts(groups.map(group => group.tradeDiscount1Minor));
    purchase.tradeDiscount2TotalMinor = sumMinorAmounts(groups.map(group => group.tradeDiscount2Minor));
    purchase.roundOffTotalMinor = sumSignedMinorAmounts(groups.map(group => group.roundOffMinor));
    purchase.netTotalMinor = sumMinorAmounts(groups.map(group => group.net));
    purchase.increment();
    await purchase.save({ session });

    await AuditLog.create(
      [{
        entityType: "purchase",
        entityId: purchase._id,
        action: "corrected",
        reason: input.reason,
        previousVersion,
        previousSnapshot,
      }],
      { session },
    );

    const auditEntries = await AuditLog.find({ entityType: "purchase", entityId: purchase._id })
      .sort({ createdAt: -1, _id: -1 })
      .select({ action: 1, reason: 1, previousVersion: 1, createdAt: 1 })
      .session(session)
      .lean<AuditEntryLean[]>();

    return serializePurchase(
      purchase.toObject() as PurchaseDetailLean,
      keptCredits.map(credit => credit.toObject() as CreditLean),
      recordedPayments,
      auditEntries,
    );
  });
}

export async function cancelPurchase(id: string, input: PurchaseCancelInput) {
  const purchaseObjectId = new Types.ObjectId(id);

  return mongoose.connection.transaction(async session => {
    const purchase = await Purchase.findById(purchaseObjectId).session(session);
    if (!purchase) throw new ApiError(404, "NOT_FOUND", "Purchase invoice not found.");
    if (purchase.status === "cancelled") {
      throw new ApiError(409, "CONFLICT", "This purchase invoice is already cancelled.");
    }
    if (input.version !== undefined && (purchase.__v ?? 0) !== input.version) {
      throw new ApiError(409, "CONFLICT", "This purchase invoice changed. Refresh it and try again.");
    }

    const linkedPayments = await Payment.find({
      status: "recorded",
      "allocations.purchaseId": purchase._id,
    })
      .select({ receiptNumber: 1 })
      .session(session)
      .lean<{ receiptNumber: string }[]>();

    if (linkedPayments.length > 0) {
      const refs = linkedPayments.map(payment => payment.receiptNumber).join(", ");
      throw new ApiError(
        409,
        "CONFLICT",
        `Cancel linked payment receipt(s) (${refs}) before cancelling this purchase invoice.`,
      );
    }

    const existingCredits = await PurchaseCredit.find({ purchaseId: purchase._id }).session(session);
    const supplierIds = existingCredits.map(credit => credit.supplierId);
    const accounts = supplierIds.length
      ? await SupplierCreditBalance.find({ _id: { $in: supplierIds } }).session(session)
      : [];
    const accountMap = new Map(accounts.map(account => [account.id.toLowerCase(), account]));
    const now = new Date();
    const balanceOps: BalanceWriteOp[] = [];

    for (const credit of existingCredits) {
      const key = credit.supplierId.toString().toLowerCase();
      const account = accountMap.get(key);
      const currentBalance = account?.balanceMinor ?? 0;
      const nextBalanceBigInt = BigInt(currentBalance) - BigInt(credit.earnedMinor) + BigInt(credit.appliedMinor);
      if (nextBalanceBigInt < 0n) {
        const shortfallMinor = Number(-nextBalanceBigInt);
        throw new ApiError(
          409,
          "CONFLICT",
          `Cannot cancel this invoice because ₹${(shortfallMinor / 100).toFixed(2)} of damage credit earned on it has already been applied to another purchase.`,
        );
      }
      const nextBalance = Number(nextBalanceBigInt);
      if (!account) {
        if (nextBalance > 0) {
          balanceOps.push({
            insertOne: {
              document: { _id: credit.supplierId, balanceMinor: nextBalance, createdAt: now, updatedAt: now, __v: 0 },
            },
          });
        }
      } else if (nextBalance !== currentBalance) {
        balanceOps.push({
          updateOne: {
            filter: { _id: credit.supplierId },
            update: { $set: { balanceMinor: nextBalance, updatedAt: now }, $inc: { __v: 1 } },
          },
        });
      }
    }

    const previousSnapshot = {
      ...purchase.toObject(),
      purchaseCredits: existingCredits.map(credit => credit.toObject()),
    };
    const previousVersion = purchase.__v ?? 0;

    if (balanceOps.length) await SupplierCreditBalance.bulkWrite(balanceOps, { session });

    purchase.status = "cancelled";
    await purchase.save({ session });

    await AuditLog.create(
      [{
        entityType: "purchase",
        entityId: purchase._id,
        action: "cancelled",
        reason: input.reason,
        previousVersion,
        previousSnapshot,
      }],
      { session },
    );

    const auditEntries = await AuditLog.find({ entityType: "purchase", entityId: purchase._id })
      .sort({ createdAt: -1, _id: -1 })
      .select({ action: 1, reason: 1, previousVersion: 1, createdAt: 1 })
      .session(session)
      .lean<AuditEntryLean[]>();

    return serializePurchase(
      purchase.toObject() as PurchaseDetailLean,
      existingCredits.map(credit => credit.toObject() as CreditLean),
      [],
      auditEntries,
    );
  });
}
