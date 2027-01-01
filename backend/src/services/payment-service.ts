import mongoose, { Types } from "mongoose";
import { AuditLog, Counter, Payment, Purchase, PurchaseCredit, Supplier } from "../models/index.ts";
import { ApiError, invalidInput } from "../utils/api-error.ts";
import {
  computeOutstandingMinor,
  paymentMatchesRequest,
  sumPaidByPurchase,
  type PaymentInput,
  type PaymentListOptions,
} from "../utils/payment-validation.ts";
import { sumMinorAmounts } from "../utils/purchase-calculation.ts";

type PurchaseLean = {
  _id: Types.ObjectId;
  invoiceNumber: string;
  businessDate: string;
  status: string;
  currency: string;
  supplierId?: Types.ObjectId | null;
  supplierInvoiceNumber?: string | null;
  suppliers?: { supplierId: Types.ObjectId; supplierName: string; supplierInvoiceNumber?: string | null }[];
  netTotalMinor: number | null;
};

type CreditLean = {
  purchaseId: Types.ObjectId;
  supplierId: Types.ObjectId;
  payableMinor: number;
};

type PaymentLean = {
  _id: Types.ObjectId;
  businessDate: string;
  receiptNumber: string;
  supplierId?: Types.ObjectId | null;
  supplierName?: string | null;
  currency: string;
  amountMinor: number;
  allocations: { purchaseId: Types.ObjectId; amountMinor: number }[];
  reference?: string | null;
  notes?: string | null;
  status: "recorded" | "cancelled";
  createdAt: Date;
  updatedAt: Date;
};

type AuditLean = {
  reason: string;
  createdAt: Date;
};

type SupplierShare = {
  payableMinor: number | null;
  supplierInvoiceNumber: string | null;
};

function resolveSupplierShare(purchase: PurchaseLean, credit: CreditLean | undefined, supplierId: string): SupplierShare | null {
  if (purchase.suppliers?.length) {
    const group = purchase.suppliers.find(entry => entry.supplierId.toString() === supplierId);
    if (!group) return null;
    if (!credit) {
      throw new ApiError(409, "CONFLICT", `Missing supplier payable record for invoice ${purchase.invoiceNumber}.`);
    }
    return {
      payableMinor: credit.payableMinor,
      supplierInvoiceNumber: group.supplierInvoiceNumber ?? purchase.supplierInvoiceNumber ?? null,
    };
  }

  if (purchase.supplierId?.toString() !== supplierId) return null;
  return {
    payableMinor: credit ? credit.payableMinor : purchase.netTotalMinor,
    supplierInvoiceNumber: purchase.supplierInvoiceNumber ?? null,
  };
}

function serializePaymentBase(payment: PaymentLean) {
  return {
    id: payment._id.toString(),
    receiptNumber: payment.receiptNumber,
    businessDate: payment.businessDate,
    supplierId: payment.supplierId?.toString() ?? null,
    supplierName: payment.supplierName ?? null,
    currency: payment.currency,
    amountMinor: payment.amountMinor,
    allocationCount: payment.allocations.length,
    reference: payment.reference ?? null,
    notes: payment.notes ?? null,
    status: payment.status,
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
  };
}

async function enrichPayment(payment: PaymentLean, session?: mongoose.ClientSession) {
  const purchaseIds = payment.allocations.map(entry => entry.purchaseId);
  const supplierId = payment.supplierId?.toString() ?? null;

  const purchasesQuery = purchaseIds.length
    ? Purchase.find({ _id: { $in: purchaseIds } })
      .select("invoiceNumber businessDate status currency supplierId supplierInvoiceNumber suppliers netTotalMinor")
      .session(session ?? null)
      .lean<PurchaseLean[]>()
    : [];
  const creditsQuery = purchaseIds.length && supplierId
    ? PurchaseCredit.find({ purchaseId: { $in: purchaseIds }, supplierId: new Types.ObjectId(supplierId) })
      .select("purchaseId supplierId payableMinor")
      .session(session ?? null)
      .lean<CreditLean[]>()
    : [];
  const auditQuery = payment.status === "cancelled"
    ? AuditLog.findOne({ entityType: "payment", entityId: payment._id, action: "cancelled" })
      .sort({ createdAt: -1 })
      .select("reason createdAt")
      .session(session ?? null)
      .lean<AuditLean>()
    : null;

  // Transaction operations must stay sequential on their shared session.
  const [purchases, credits, cancellationAudit] = session
    ? [await purchasesQuery, await creditsQuery, await auditQuery] as const
    : await Promise.all([purchasesQuery, creditsQuery, auditQuery]);

  const purchaseMap = new Map(purchases.map(purchase => [purchase._id.toString(), purchase]));
  const creditMap = new Map(credits.map(credit => [credit.purchaseId.toString(), credit]));

  return buildPaymentDetail(payment, purchaseMap, creditMap, cancellationAudit);
}

function buildPaymentDetail(
  payment: PaymentLean,
  purchaseMap: ReadonlyMap<string, PurchaseLean>,
  creditMap: ReadonlyMap<string, CreditLean>,
  cancellationAudit: AuditLean | null,
) {
  const supplierId = payment.supplierId?.toString() ?? null;
  return {
    ...serializePaymentBase(payment),
    allocations: payment.allocations.map(allocation => {
      const id = allocation.purchaseId.toString();
      const purchase = purchaseMap.get(id);
      const credit = creditMap.get(id);
      const share = purchase && supplierId
        ? resolveSupplierShare(purchase, credit, supplierId)
        : null;
      return {
        purchaseId: id,
        amountMinor: allocation.amountMinor,
        invoiceNumber: purchase?.invoiceNumber ?? null,
        supplierInvoiceNumber: share?.supplierInvoiceNumber ?? purchase?.supplierInvoiceNumber ?? null,
        businessDate: purchase?.businessDate ?? null,
        payableMinor: share?.payableMinor ?? purchase?.netTotalMinor ?? null,
      };
    }),
    cancellation: cancellationAudit
      ? { reason: cancellationAudit.reason, cancelledAt: cancellationAudit.createdAt.toISOString() }
      : null,
  };
}

async function existingPaymentResult(input: PaymentInput, session?: mongoose.ClientSession) {
  const existing = await Payment.findOne({ idempotencyKey: input.idempotencyKey })
    .session(session ?? null)
    .lean<PaymentLean>();
  if (!existing) return null;

  const matches = paymentMatchesRequest(
    {
      businessDate: existing.businessDate,
      supplierId: existing.supplierId?.toString() ?? null,
      amountMinor: existing.amountMinor,
      allocations: existing.allocations.map(entry => ({
        purchaseId: entry.purchaseId.toString(),
        amountMinor: entry.amountMinor,
      })),
      reference: existing.reference ?? "",
      notes: existing.notes ?? "",
    },
    input,
  );
  if (!matches) {
    throw new ApiError(409, "CONFLICT", "This payment request ID has already been used.");
  }

  return enrichPayment(existing, session);
}

export async function getOutstandingForSupplier(supplierId: string) {
  const supplierObjectId = new Types.ObjectId(supplierId);
  const [supplier, purchases] = await Promise.all([
    Supplier.findById(supplierObjectId).lean<{ _id: Types.ObjectId; name: string; active: boolean }>(),
    Purchase.find({
      status: "finalized",
      $or: [
        { supplierId: supplierObjectId },
        { "suppliers.supplierId": supplierObjectId },
      ],
    }).sort({ businessDate: 1, createdAt: 1, _id: 1 }).lean<PurchaseLean[]>(),
  ]);
  if (!supplier) throw new ApiError(404, "NOT_FOUND", "Supplier not found.");

  if (!purchases.length) {
    return {
      supplierId: supplier._id.toString(),
      supplierName: supplier.name,
      active: supplier.active,
      totalOutstandingMinor: 0,
      invoices: [],
    };
  }

  const purchaseIds = purchases.map(purchase => purchase._id);
  const purchaseIdSet = new Set(purchaseIds.map(id => id.toString()));

  const [credits, payments] = await Promise.all([
    PurchaseCredit.find({ purchaseId: { $in: purchaseIds }, supplierId: supplierObjectId }).lean<CreditLean[]>(),
    Payment.find({
      status: "recorded",
      supplierId: supplierObjectId,
      "allocations.purchaseId": { $in: purchaseIds },
    }).lean<{ allocations: { purchaseId: Types.ObjectId; amountMinor: number }[] }[]>(),
  ]);

  const creditMap = new Map(credits.map(credit => [credit.purchaseId.toString(), credit]));
  const paidMap = sumPaidByPurchase(
    payments.map(payment => ({
      allocations: payment.allocations.map(entry => ({
        purchaseId: entry.purchaseId.toString(),
        amountMinor: entry.amountMinor,
      })),
    })),
    purchaseIdSet,
  );

  const invoices = [];
  for (const purchase of purchases) {
    const id = purchase._id.toString();
    const share = resolveSupplierShare(purchase, creditMap.get(id), supplierId);
    if (!share || share.payableMinor === null) continue;
    const paidMinor = paidMap.get(id) ?? 0;
    const outstandingMinor = computeOutstandingMinor(share.payableMinor, paidMinor);
    if (outstandingMinor === 0) continue;
    invoices.push({
      purchaseId: id,
      invoiceNumber: purchase.invoiceNumber,
      supplierInvoiceNumber: share.supplierInvoiceNumber,
      businessDate: purchase.businessDate,
      supplierCount: purchase.suppliers?.length ?? 1,
      payableMinor: share.payableMinor,
      paidMinor,
      outstandingMinor,
    });
  }

  return {
    supplierId: supplier._id.toString(),
    supplierName: supplier.name,
    active: supplier.active,
    totalOutstandingMinor: sumMinorAmounts(invoices.map(invoice => invoice.outstandingMinor)),
    invoices,
  };
}

export async function listPayments(options: PaymentListOptions) {
  const filter: Record<string, unknown> = {};
  if (options.supplierId) filter.supplierId = new Types.ObjectId(options.supplierId);
  if (options.purchaseId) filter["allocations.purchaseId"] = new Types.ObjectId(options.purchaseId);
  if (options.status !== "all") filter.status = options.status;
  if (options.businessDate) filter.businessDate = options.businessDate;

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .sort({ businessDate: -1, createdAt: -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .lean<PaymentLean[]>(),
    Payment.countDocuments(filter),
  ]);

  return {
    data: payments.map(payment => ({
      ...serializePaymentBase(payment),
      allocations: payment.allocations.map(entry => ({
        purchaseId: entry.purchaseId.toString(),
        amountMinor: entry.amountMinor,
      })),
    })),
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit),
    },
  };
}

export async function getPayment(id: string) {
  const payment = await Payment.findById(new Types.ObjectId(id)).lean<PaymentLean>();
  if (!payment) throw new ApiError(404, "NOT_FOUND", "Payment receipt not found.");
  return enrichPayment(payment);
}

export async function getPaymentByRequest(key: string) {
  const payment = await Payment.findOne({ idempotencyKey: key }).lean<PaymentLean>();
  if (!payment) throw new ApiError(404, "NOT_FOUND", "Payment receipt not found.");
  return enrichPayment(payment);
}

export async function savePayment(input: PaymentInput) {
  const previous = await existingPaymentResult(input);
  if (previous) return previous;

  const supplierObjectId = new Types.ObjectId(input.supplierId);
  const purchaseObjectIds = input.allocations.map(entry => new Types.ObjectId(entry.purchaseId));
  const purchaseIdSet = new Set(input.allocations.map(entry => entry.purchaseId));

  try {
    return await mongoose.connection.transaction(async session => {
      const existing = await existingPaymentResult(input, session);
      if (existing) return existing;

      // Keep transaction operations sequential per session while batching lookups.
      const supplier = await Supplier.findById(supplierObjectId).session(session).lean<{ _id: Types.ObjectId; name: string }>();
      if (!supplier) throw invalidInput("Choose an existing supplier.");

      const purchases = await Purchase.find({ _id: { $in: purchaseObjectIds } })
        .session(session)
        .lean<PurchaseLean[]>();
      const credits = await PurchaseCredit.find({ purchaseId: { $in: purchaseObjectIds }, supplierId: supplierObjectId })
        .session(session)
        .lean<CreditLean[]>();
      const recordedPayments = await Payment.find({
        status: "recorded",
        supplierId: supplierObjectId,
        "allocations.purchaseId": { $in: purchaseObjectIds },
      })
        .session(session)
        .lean<{ allocations: { purchaseId: Types.ObjectId; amountMinor: number }[] }[]>();

      const purchaseMap = new Map(purchases.map(purchase => [purchase._id.toString(), purchase]));
      const creditMap = new Map(credits.map(credit => [credit.purchaseId.toString(), credit]));
      const paidMap = sumPaidByPurchase(
        recordedPayments.map(payment => ({
          allocations: payment.allocations.map(entry => ({
            purchaseId: entry.purchaseId.toString(),
            amountMinor: entry.amountMinor,
          })),
        })),
        purchaseIdSet,
      );

      for (const allocation of input.allocations) {
        const purchase = purchaseMap.get(allocation.purchaseId);
        if (!purchase) throw invalidInput("One or more selected purchase invoices were not found.");
        if (purchase.status !== "finalized") {
          throw invalidInput(`Invoice ${purchase.invoiceNumber} is not finalized and cannot receive payments.`);
        }
        if (purchase.currency !== "INR") {
          throw invalidInput(`Invoice ${purchase.invoiceNumber} must use INR.`);
        }
        const share = resolveSupplierShare(purchase, creditMap.get(allocation.purchaseId), input.supplierId);
        if (!share) {
          throw invalidInput(`Invoice ${purchase.invoiceNumber} does not belong to ${supplier.name}.`);
        }
        if (share.payableMinor === null) {
          throw invalidInput(`Invoice ${purchase.invoiceNumber} does not have a finalized payable amount.`);
        }

        const alreadyPaidMinor = paidMap.get(allocation.purchaseId) ?? 0;
        const remainingMinor = computeOutstandingMinor(share.payableMinor, alreadyPaidMinor);
        if (remainingMinor === 0) {
          throw invalidInput(`Invoice ${purchase.invoiceNumber} is already fully paid for ${supplier.name}.`);
        }
        if (allocation.amountMinor > remainingMinor) {
          throw invalidInput(
            `Payment for invoice ${purchase.invoiceNumber} exceeds the remaining balance of ₹${(remainingMinor / 100).toFixed(2)}.`,
          );
        }
      }

      // Incrementing the shared counter serializes concurrent payments so overpayments cannot slip through.
      const counter = await Counter.findOneAndUpdate(
        { _id: "paymentReceipt" },
        { $inc: { sequence: 1 } },
        { upsert: true, returnDocument: "after", session },
      );
      const receiptNumber = `PAY-${String(counter!.sequence).padStart(6, "0")}`;

      const [created] = await Payment.create(
        [{
          businessDate: input.businessDate,
          receiptNumber,
          idempotencyKey: input.idempotencyKey,
          supplierId: supplier._id,
          supplierName: supplier.name,
          currency: "INR",
          amountMinor: input.amountMinor,
          allocations: input.allocations.map(entry => ({
            purchaseId: new Types.ObjectId(entry.purchaseId),
            amountMinor: entry.amountMinor,
          })),
          ...(input.reference ? { reference: input.reference } : {}),
          ...(input.notes ? { notes: input.notes } : {}),
          status: "recorded",
        }],
        { session },
      );

      return buildPaymentDetail(created.toObject() as PaymentLean, purchaseMap, creditMap, null);
    });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      const existing = await existingPaymentResult(input);
      if (existing) return existing;
    }
    throw error;
  }
}

export async function cancelPayment(id: string, reason: string) {
  const paymentObjectId = new Types.ObjectId(id);

  return mongoose.connection.transaction(async session => {
    const payment = await Payment.findById(paymentObjectId).session(session);
    if (!payment) throw new ApiError(404, "NOT_FOUND", "Payment receipt not found.");
    if (payment.status === "cancelled") {
      throw new ApiError(409, "CONFLICT", "This payment receipt is already cancelled.");
    }

    const previousSnapshot = payment.toObject();
    const previousVersion = payment.__v ?? 0;

    payment.status = "cancelled";
    await payment.save({ session });

    const [audit] = await AuditLog.create(
      [{
        entityType: "payment",
        entityId: payment._id,
        action: "cancelled",
        reason,
        previousVersion,
        previousSnapshot,
      }],
      { session },
    );

    const lean = payment.toObject() as PaymentLean;
    const purchaseIds = lean.allocations.map(entry => entry.purchaseId);
    const purchases = purchaseIds.length
      ? await Purchase.find({ _id: { $in: purchaseIds } }).session(session).lean<PurchaseLean[]>()
      : [];
    const credits = purchaseIds.length && lean.supplierId
      ? await PurchaseCredit.find({ purchaseId: { $in: purchaseIds }, supplierId: lean.supplierId })
        .session(session)
        .lean<CreditLean[]>()
      : [];

    const purchaseMap = new Map(purchases.map(purchase => [purchase._id.toString(), purchase]));
    const creditMap = new Map(credits.map(credit => [credit.purchaseId.toString(), credit]));
    return buildPaymentDetail(lean, purchaseMap, creditMap, { reason: audit.reason, createdAt: audit.createdAt });
  });
}
