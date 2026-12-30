import { createHash } from "node:crypto";
import mongoose, { Types } from "mongoose";
import { Counter, Product, Purchase, PurchaseCredit, Supplier, SupplierCreditBalance, SupplierProduct } from "../models/index.ts";
import { decimalAtMost, isNonnegativeDecimal } from "../models/fields.ts";
import { ApiError, invalidInput } from "../utils/api-error.ts";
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
  const allowed = ["businessDate", "supplierId", "supplierInvoiceNumber", "idempotencyKey", "creditAppliedMinor", "items"];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw invalidInput("Unknown purchase field.");
  const businessDate = input.businessDate;
  if (typeof businessDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw invalidInput("Enter a valid purchase date.");
  const date = new Date(`${businessDate}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== businessDate) throw invalidInput("Enter a valid purchase date.");
  if (typeof input.idempotencyKey !== "string" || !input.idempotencyKey.trim() || input.idempotencyKey.length > 200) throw invalidInput("A purchase request ID is required.");
  if (input.supplierInvoiceNumber !== undefined && typeof input.supplierInvoiceNumber !== "string") throw invalidInput("Enter a valid supplier invoice reference.");
  if (!Array.isArray(input.items) || !input.items.length) throw invalidInput("Add at least one product.");

  const items = input.items.map(value => {
    const row = object(value);
    if (Object.keys(row).some(key => !["productId", "quantity", "damagedQuantity", "unitPriceMinor", "less", "damageCreditMinor"].includes(key))) throw invalidInput("Unknown purchase line field.");
    const delivered = quantity(row.quantity);
    const damaged = quantity(row.damagedQuantity);
    if (decimalAtMost(delivered, Types.Decimal128.fromString("0")) || !decimalAtMost(damaged, delivered)) throw invalidInput("Enter a positive quantity and damage no greater than the quantity.");
    const credit = money(row.damageCreditMinor);
    if (credit && decimalAtMost(damaged, Types.Decimal128.fromString("0"))) throw invalidInput("Damage credit requires a damaged quantity.");
    const less = readDiscount(row.less, "less");
    if (!less) throw invalidInput("Choose a LESS type for every line.");
    const unitPriceMinor = money(row.unitPriceMinor);
    try {
      const amounts = calculatePurchaseLine(delivered.toString(), unitPriceMinor, discountJson(less));
      return { productId: parseRecordId(row.productId), quantity: delivered, damagedQuantity: damaged, unitPriceMinor, less, damageCreditMinor: credit, ...amounts };
    } catch (error) { throw invalidInput(error instanceof Error ? error.message : "Invalid line amounts."); }
  });
  if (new Set(items.map(item => item.productId)).size !== items.length) throw invalidInput("A product can appear only once in an invoice.");
  return { businessDate, supplierId: parseRecordId(input.supplierId), supplierInvoiceNumber: String(input.supplierInvoiceNumber ?? "").trim(), idempotencyKey: input.idempotencyKey.trim(), creditAppliedMinor: money(input.creditAppliedMinor), items };
}

export async function getSupplierCreditBalance(supplierId: string) {
  const account = await SupplierCreditBalance.findById(supplierId);
  return { balanceMinor: account?.balanceMinor ?? 0 };
}

export async function listPurchases(page: number, limit: number) {
  const [purchases, total] = await Promise.all([Purchase.find().sort({ businessDate: -1, createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit), Purchase.countDocuments()]);
  const credits = await PurchaseCredit.find({ purchaseId: { $in: purchases.map(purchase => purchase._id) } });
  const creditMap = new Map(credits.map(credit => [credit.purchaseId.toString(), credit]));
  return { data: purchases.map(purchase => ({
    id: purchase.id, invoiceNumber: purchase.invoiceNumber, businessDate: purchase.businessDate, supplierName: purchase.supplierName, status: purchase.status,
    netTotalMinor: purchase.netTotalMinor, payableMinor: creditMap.get(purchase.id)?.payableMinor ?? purchase.netTotalMinor,
  })), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getPurchase(id: string) {
  const purchase = await Purchase.findById(id);
  if (!purchase) throw new ApiError(404, "NOT_FOUND", "Purchase invoice not found.");
  const credit = await PurchaseCredit.findOne({ purchaseId: purchase._id });
  return {
    id: purchase.id, invoiceNumber: purchase.invoiceNumber, businessDate: purchase.businessDate, supplierName: purchase.supplierName,
    supplierInvoiceNumber: purchase.supplierInvoiceNumber ?? null, status: purchase.status, grossTotalMinor: purchase.grossTotalMinor,
    discountTotalMinor: purchase.discountTotalMinor, netTotalMinor: purchase.netTotalMinor, payableMinor: credit?.payableMinor ?? purchase.netTotalMinor,
    creditEarnedMinor: credit?.earnedMinor ?? 0, creditAppliedMinor: credit?.appliedMinor ?? 0,
    items: purchase.items.map(line => ({ productId: line.productId.toString(), productName: line.productName, unit: line.unit ?? null,
      quantity: line.quantity.toString(), damagedQuantity: line.damagedQuantity.toString(), unitPriceMinor: line.unitPriceMinor,
      discountAmountMinor: line.discountAmountMinor, totalAmountMinor: line.totalAmountMinor,
      damageCreditMinor: credit?.lines.find(item => item.productId.equals(line.productId))?.creditMinor ?? 0 })),
  };
}

async function existingResult(key: string, fingerprint: string, session?: mongoose.ClientSession) {
  const purchase = await Purchase.findOne({ idempotencyKey: key }).session(session ?? null);
  if (!purchase) return null;
  const credit = await PurchaseCredit.findOne({ purchaseId: purchase._id }).session(session ?? null);
  if (!credit || credit.requestFingerprint !== fingerprint) throw new ApiError(409, "CONFLICT", "This purchase request ID has already been used.");
  return { id: purchase.id, invoiceNumber: purchase.invoiceNumber, businessDate: purchase.businessDate, supplierName: purchase.supplierName, grossTotalMinor: purchase.grossTotalMinor, discountTotalMinor: purchase.discountTotalMinor, netTotalMinor: purchase.netTotalMinor, creditEarnedMinor: credit.earnedMinor, creditAppliedMinor: credit.appliedMinor, payableMinor: credit.payableMinor, creditBalanceMinor: credit.balanceAfterMinor };
}

export async function savePurchase(input: ReturnType<typeof parsePurchaseInput>) {
  const fingerprint = createHash("sha256").update(JSON.stringify({ ...input, items: input.items.map(line => ({ ...line, quantity: line.quantity.toString(), damagedQuantity: line.damagedQuantity.toString(), less: discountJson(line.less) })) })).digest("hex");
  try {
    return await mongoose.connection.transaction(async session => {
      const existing = await existingResult(input.idempotencyKey, fingerprint, session);
      if (existing) return existing;
      const supplier = await Supplier.findById(input.supplierId).session(session);
      if (!supplier?.active) throw invalidInput("Choose an active supplier.");
      const ids = input.items.map(line => line.productId);
      const products = await Product.find({ _id: { $in: ids }, active: true }).session(session);
      const prices = await SupplierProduct.find({ supplierId: input.supplierId, productId: { $in: ids }, active: true }).session(session);
      if (products.length !== ids.length || prices.length !== ids.length) throw invalidInput("Every product must have active pricing for this supplier.");
      if (products.some(product => product.currency !== "INR")) throw invalidInput("Purchase currency must be INR.");
      const productMap = new Map(products.map(product => [product.id, product]));
      const lines = input.items.map(line => {
        const product = productMap.get(line.productId)!;
        return { productId: product._id, productName: product.name, unit: product.unit, unitPriceMinor: line.unitPriceMinor, quantity: line.quantity, damagedQuantity: line.damagedQuantity, less: line.less,
          damageTreatment: "reportedOnly", grossAmountMinor: line.grossAmountMinor, damageDeductionMinor: 0, discountAmountMinor: line.discountAmountMinor, totalAmountMinor: line.totalAmountMinor };
      });
      const gross = sumMinorAmounts(input.items.map(line => line.grossAmountMinor));
      const discount = sumMinorAmounts(input.items.map(line => line.discountAmountMinor));
      const net = sumMinorAmounts(input.items.map(line => line.totalAmountMinor));
      const earned = sumMinorAmounts(input.items.map(line => line.damageCreditMinor));
      const account = await SupplierCreditBalance.findById(supplier._id).session(session);
      const prior = account?.balanceMinor ?? 0;
      if (input.creditAppliedMinor > prior || input.creditAppliedMinor > net) throw invalidInput("Applied credit exceeds the available prior balance or invoice amount.");
      const balance = sumMinorAmounts([prior - input.creditAppliedMinor, earned]);
      if (account) { account.balanceMinor = balance; await account.save({ session }); }
      else await SupplierCreditBalance.create([{ _id: supplier._id, balanceMinor: balance }], { session });
      const counter = await Counter.findOneAndUpdate({ _id: "purchaseInvoice" }, { $inc: { sequence: 1 } }, { upsert: true, returnDocument: "after", session });
      const [purchase] = await Purchase.create([{ businessDate: input.businessDate, invoiceNumber: `PUR-${String(counter!.sequence).padStart(6, "0")}`, idempotencyKey: input.idempotencyKey, supplierId: supplier._id, supplierName: supplier.name, supplierInvoiceNumber: input.supplierInvoiceNumber || undefined, items: lines, grossTotalMinor: gross, damageTotalMinor: 0, discountTotalMinor: discount, netTotalMinor: net, status: "finalized" }], { session });
      await PurchaseCredit.create([{ purchaseId: purchase._id, supplierId: supplier._id, requestFingerprint: fingerprint, earnedMinor: earned, appliedMinor: input.creditAppliedMinor, payableMinor: net - input.creditAppliedMinor, balanceAfterMinor: balance, lines: input.items.map(line => ({ productId: line.productId, creditMinor: line.damageCreditMinor })) }], { session });
      return existingResult(input.idempotencyKey, fingerprint, session);
    });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      const existing = await existingResult(input.idempotencyKey, fingerprint);
      if (existing) return existing;
    }
    throw error;
  }
}
