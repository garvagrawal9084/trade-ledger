import { createHash } from "node:crypto";
import mongoose, { Types } from "mongoose";
import { Counter, Payment, Product, Purchase, PurchaseCredit, Supplier, SupplierCreditBalance, SupplierProduct } from "../models/index.ts";
import { decimalAtMost, decimalsAddTo, isNonnegativeDecimal } from "../models/fields.ts";
import { ApiError, invalidInput } from "../utils/api-error.ts";
import { computeOutstandingMinor } from "../utils/payment-validation.ts";
import { calculatePurchaseLine, sumMinorAmounts } from "../utils/purchase-calculation.ts";
import { parseRecordId, readDiscount, type DiscountInput } from "../validators/master-data.ts";

function object(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalidInput("Expected an object.");
  return value as Record<string, unknown>;
}

function money(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw invalidInput("Enter a nonnegative amount in minor units.");
  return value;
}

function nonnegativeInteger(value: unknown, field: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw invalidInput(`${field} must be a nonnegative whole number.`);
  }
  return value;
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

export function parsePurchaseInput(body: unknown) {
  const input = object(body);
  const legacy = !Object.hasOwn(input, "suppliers");
  const allowed = legacy ? ["businessDate", "supplierId", "supplierInvoiceNumber", "idempotencyKey", "creditAppliedMinor", "items"] : ["businessDate", "idempotencyKey", "supplierInvoiceNumber", "suppliers"];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw invalidInput("Unknown purchase field.");
  const businessDate = input.businessDate;
  if (typeof businessDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw invalidInput("Enter a valid purchase date.");
  const date = new Date(`${businessDate}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== businessDate) throw invalidInput("Enter a valid purchase date.");
  if (typeof input.idempotencyKey !== "string" || !input.idempotencyKey.trim() || input.idempotencyKey.length > 200) throw invalidInput("A purchase request ID is required.");
  if (!legacy && input.supplierInvoiceNumber !== undefined && typeof input.supplierInvoiceNumber !== "string") throw invalidInput("Enter a valid invoice number.");
  const groups = legacy ? [input] : input.suppliers;
  if (!Array.isArray(groups) || !groups.length) throw invalidInput("Add at least one supplier.");
  const suppliers = groups.map(value => parseSupplierPurchase(value, legacy));
  if (new Set(suppliers.map(supplier => supplier.supplierId)).size !== suppliers.length) throw invalidInput("A supplier can appear only once in an invoice.");
  const supplierInvoiceNumber = legacy ? suppliers[0].supplierInvoiceNumber : String(input.supplierInvoiceNumber ?? "").trim();
  return { businessDate, idempotencyKey: input.idempotencyKey.trim(), supplierInvoiceNumber, suppliers, legacy };
}

function parseSupplierPurchase(value: unknown, legacy: boolean) {
  const input = object(value);
  if (!legacy && Object.keys(input).some(key => !["supplierId", "supplierInvoiceNumber", "creditAppliedMinor", "items"].includes(key))) throw invalidInput("Unknown supplier purchase field.");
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
      const submittedQuantity = Object.hasOwn(row, "quantity") ? quantity(row.quantity) : null;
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
  return { supplierId: legacy ? supplierId : supplierId.toLowerCase(), supplierInvoiceNumber: String(input.supplierInvoiceNumber ?? "").trim(), creditAppliedMinor: money(input.creditAppliedMinor), items };
}

export async function getSupplierCreditBalance(supplierId: string) {
  const account = await SupplierCreditBalance.findById(supplierId);
  return { balanceMinor: account?.balanceMinor ?? 0 };
}

type PurchaseDocument = InstanceType<typeof Purchase>;
type CreditDocument = InstanceType<typeof PurchaseCredit>;
type SupplierPurchaseInput = ReturnType<typeof parseSupplierPurchase>;
type PurchaseSnapshotSource = {
  suppliers?: { supplierId: Types.ObjectId; supplierName: string; supplierInvoiceNumber?: string | null }[] | null;
  supplierId?: Types.ObjectId | null;
  supplierName: string;
  supplierInvoiceNumber?: string | null;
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
  netTotalMinor: number | null;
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
    supplierId: supplier.supplierId.toString(), supplierName: supplier.supplierName, supplierInvoiceNumber: supplier.supplierInvoiceNumber ?? null,
  })) : [{ supplierId: purchase.supplierId?.toString() ?? null, supplierName: purchase.supplierName, supplierInvoiceNumber: purchase.supplierInvoiceNumber ?? null }];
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

export async function listPurchases(page: number, limit: number) {
  const [purchases, total] = await Promise.all([
    Purchase.aggregate<PurchaseListRow>([
      { $sort: { businessDate: -1, createdAt: -1, _id: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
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
    Purchase.countDocuments(),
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
  }), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getPurchase(id: string) {
  const purchaseId = new Types.ObjectId(id);
  const [purchase, credits, recordedPayments] = await Promise.all([
    Purchase.findById(purchaseId).lean<PurchaseDetailLean>(),
    PurchaseCredit.find({ purchaseId }).lean<CreditLean[]>(),
    Payment.find({ status: "recorded", "allocations.purchaseId": purchaseId })
      .sort({ businessDate: -1, createdAt: -1, _id: -1 })
      .lean<PurchasePaymentLean[]>(),
  ]);
  if (!purchase) throw new ApiError(404, "NOT_FOUND", "Purchase invoice not found.");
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
    const netTotalMinor = items.some(line => line.totalAmountMinor == null) ? null : sumMinorAmounts(items.map(line => line.totalAmountMinor!));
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
    grossTotalMinor: purchase.grossTotalMinor, damageTotalMinor: purchase.damageTotalMinor ?? null, discountTotalMinor: purchase.discountTotalMinor, netTotalMinor: purchase.netTotalMinor,
    currency: purchase.currency ?? "INR",
    payableMinor, paidMinor, outstandingMinor, creditEarnedMinor: totals.creditEarnedMinor,
    creditAppliedMinor: totals.creditAppliedMinor, suppliers, payments, items: suppliers.flatMap(supplier => supplier.items),
  };
}

function formatPurchaseResult(purchase: PurchaseDocument, credits: CreditDocument[]) {
  const suppliers = supplierSnapshots(purchase);
  return { id: purchase.id, invoiceNumber: purchase.invoiceNumber, supplierInvoiceNumber: purchase.supplierInvoiceNumber ?? null,
    businessDate: purchase.businessDate, supplierName: purchase.supplierName,
    grossTotalMinor: purchase.grossTotalMinor, damageTotalMinor: purchase.damageTotalMinor ?? null, discountTotalMinor: purchase.discountTotalMinor, netTotalMinor: purchase.netTotalMinor,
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
  const suppliers = supplierSnapshots(purchase);
  if (credits.length !== suppliers.length || credits.some(credit => credit.requestFingerprint !== fingerprint) ||
    suppliers.some(supplier => !credits.some(credit => credit.supplierId.toString() === supplier.supplierId))) {
    throw new ApiError(409, "CONFLICT", "This purchase request ID has already been used.");
  }
  return formatPurchaseResult(purchase, credits);
}

function makeFingerprint(input: ReturnType<typeof parsePurchaseInput>) {
  const suppliers = input.suppliers.map(supplier => ({ ...supplier, items: supplier.items.map(line => {
    const base = { ...line,
      quantity: line.quantity?.toString() ?? null, damagedQuantity: line.damagedQuantity.toString(), less: discountJson(line.less) };
    if (line.crateCount === null) {
      const { crateCount: _crateCount, loosePieces: _loosePieces, ...legacyLine } = base;
      return legacyLine;
    }
    return base;
  }) }));
  // Existing single-supplier requests must retain their original idempotency fingerprint.
  const body = input.legacy ? { businessDate: input.businessDate, supplierId: suppliers[0].supplierId,
    supplierInvoiceNumber: suppliers[0].supplierInvoiceNumber, idempotencyKey: input.idempotencyKey,
    creditAppliedMinor: suppliers[0].creditAppliedMinor, items: suppliers[0].items }
    : { businessDate: input.businessDate, idempotencyKey: input.idempotencyKey,
      ...(input.supplierInvoiceNumber ? { supplierInvoiceNumber: input.supplierInvoiceNumber } : {}), suppliers };
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

type BalanceWriteOp =
  | { insertOne: { document: { _id: Types.ObjectId; balanceMinor: number; createdAt: Date; updatedAt: Date; __v: number } } }
  | { updateOne: { filter: { _id: Types.ObjectId }; update: { $set: { balanceMinor: number; updatedAt: Date }; $inc: { __v: number } } } };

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
      if (line.crateCount !== null) {
        if (product.piecesPerCrate == null) {
          throw invalidInput(`${product.name} is not configured as a crate product.`);
        }
        const totalPieces =
          BigInt(line.crateCount) * BigInt(product.piecesPerCrate) + BigInt(line.loosePieces ?? 0);
        if (totalPieces <= 0n) {
          throw invalidInput(`Enter at least one crate or loose piece for ${product.name}.`);
        }
        const delivered = Types.Decimal128.fromString(totalPieces.toString());
        if (
          line.quantity !== null &&
          !decimalsAddTo(delivered, Types.Decimal128.fromString("0"), line.quantity)
        ) {
          throw invalidInput(
            `Submitted quantity for ${product.name} does not match crates × pieces per crate + loose pieces.`,
          );
        }
        if (!decimalAtMost(line.damagedQuantity, delivered)) {
          throw invalidInput(`Damaged pieces cannot exceed total pieces received (${totalPieces.toString()} pcs) for ${product.name}.`);
        }
        let amounts: ReturnType<typeof calculatePurchaseLine>;
        try {
          amounts = calculatePurchaseLine(delivered.toString(), line.unitPriceMinor, discountJson(line.less));
        } catch (error) {
          throw invalidInput(error instanceof Error ? error.message : "Invalid line amounts.");
        }
        return {
          productId: product._id,
          productName: product.name,
          unit: product.unit,
          piecesPerCrate: product.piecesPerCrate,
          crateCount: line.crateCount,
          loosePieces: line.loosePieces ?? 0,
          unitPriceMinor: line.unitPriceMinor,
          quantity: delivered,
          damagedQuantity: line.damagedQuantity,
          less: line.less,
          damageTreatment: "reportedOnly",
          grossAmountMinor: amounts.grossAmountMinor,
          damageDeductionMinor: 0,
          discountAmountMinor: amounts.discountAmountMinor,
          totalAmountMinor: amounts.totalAmountMinor,
        };
      }
      return {
        productId: product._id,
        productName: product.name,
        unit: product.unit,
        unitPriceMinor: line.unitPriceMinor,
        quantity: line.quantity!,
        damagedQuantity: line.damagedQuantity,
        less: line.less,
        damageTreatment: "reportedOnly",
        grossAmountMinor: line.grossAmountMinor!,
        damageDeductionMinor: 0,
        discountAmountMinor: line.discountAmountMinor!,
        totalAmountMinor: line.totalAmountMinor!,
      };
    });
    const gross = sumMinorAmounts(lines.map(line => line.grossAmountMinor));
    const discount = sumMinorAmounts(lines.map(line => line.discountAmountMinor));
    const net = sumMinorAmounts(lines.map(line => line.totalAmountMinor));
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
    return { supplier: { supplierId: supplier._id, supplierName: supplier.name, supplierInvoiceNumber: input.supplierInvoiceNumber || undefined },
      lines, gross, discount, net, credit: { supplierId: supplier._id, earnedMinor: earned, appliedMinor: input.creditAppliedMinor,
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
        ...(groups.length === 1 ? groups[0].supplier : {}),
        ...(invoiceRef ? { supplierInvoiceNumber: invoiceRef } : {}),
        ...(input.legacy ? {} : { suppliers: groups.map(group => group.supplier) }),
        items: groups.flatMap(group => group.lines.map(line => input.legacy ? line : { ...line, supplierId: group.supplier.supplierId })),
        grossTotalMinor: sumMinorAmounts(groups.map(group => group.gross)), damageTotalMinor: 0,
        discountTotalMinor: sumMinorAmounts(groups.map(group => group.discount)), netTotalMinor: sumMinorAmounts(groups.map(group => group.net)), status: "finalized" }], { session });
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
