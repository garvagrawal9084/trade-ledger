import mongoose, { Types } from "mongoose";
import {
  AuditLog,
  Counter,
  DamageHandover,
  DriverSale,
  Supplier,
  SupplierCreditBalance,
} from "../models/index.ts";
import { ApiError, invalidInput } from "../utils/api-error.ts";
import {
  addDecimals,
  compareDecimals,
  normalizeDecimalQuantity,
  subtractDecimals,
  sumMinorAmounts,
} from "../utils/driver-sale-calculation.ts";
import type {
  DamageHandoverCancelInput,
  DamageHandoverCreateInput,
  DamageHandoverListOptions,
  PendingDamageListOptions,
} from "../utils/damage-handover-validation.ts";
import { handoverMatchesCreateInput } from "../utils/damage-handover-validation.ts";

type HandoverItemLean = {
  driverSaleId: Types.ObjectId;
  dispatchNumber: string;
  dispatchBusinessDate: string;
  driverId: Types.ObjectId;
  driverName: string;
  productId: Types.ObjectId;
  productName: string;
  unit?: string | null;
  piecesPerCrate?: number | null;
  quantity: Types.Decimal128;
  creditMinor: number;
};

type DamageHandoverLean = {
  _id: Types.ObjectId;
  businessDate: string;
  handoverNumber: string;
  supplierId: Types.ObjectId;
  supplierName: string;
  currency: string;
  items: HandoverItemLean[];
  totalCreditMinor: number;
  creditBalanceAfterMinor: number;
  reference?: string | null;
  notes?: string | null;
  status: "recorded" | "cancelled";
  __v?: number;
  createdAt: Date;
  updatedAt: Date;
};

type AuditEntryLean = {
  _id: Types.ObjectId;
  action: "corrected" | "cancelled";
  reason: string;
  previousVersion: number;
  createdAt: Date;
};

type SaleDamageLine = {
  productId: Types.ObjectId;
  productName: string;
  unit?: string | null;
  piecesPerCrate?: number | null;
  saleUnitPriceMinor: number;
  damagedQuantity?: Types.Decimal128 | null;
  damageReturnAmountMinor?: number | null;
};

type SaleDamageLean = {
  _id: Types.ObjectId;
  dispatchNumber: string;
  businessDate: string;
  driverId: Types.ObjectId;
  driverName: string;
  currency: string;
  status: string;
  items: SaleDamageLine[];
};

function decimalToText(value: Types.Decimal128 | string | null | undefined): string {
  if (value === null || value === undefined) return "0";
  try {
    return normalizeDecimalQuantity(value.toString());
  } catch {
    return value.toString();
  }
}

function serializeBase(record: DamageHandoverLean) {
  return {
    id: record._id.toString(),
    handoverNumber: record.handoverNumber,
    businessDate: record.businessDate,
    supplierId: record.supplierId.toString(),
    supplierName: record.supplierName,
    currency: record.currency,
    itemCount: record.items.length,
    totalCreditMinor: record.totalCreditMinor,
    creditBalanceAfterMinor: record.creditBalanceAfterMinor,
    reference: record.reference ?? null,
    notes: record.notes ?? null,
    status: record.status,
    version: record.__v ?? 0,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function serializeLine(line: HandoverItemLean) {
  return {
    driverSaleId: line.driverSaleId.toString(),
    dispatchNumber: line.dispatchNumber,
    dispatchBusinessDate: line.dispatchBusinessDate,
    driverId: line.driverId.toString(),
    driverName: line.driverName,
    productId: line.productId.toString(),
    productName: line.productName,
    unit: line.unit ?? null,
    piecesPerCrate: line.piecesPerCrate ?? null,
    quantity: decimalToText(line.quantity),
    creditMinor: line.creditMinor,
  };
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

async function serializeDetail(record: DamageHandoverLean, session?: mongoose.ClientSession) {
  const auditEntries = await AuditLog.find({ entityType: "damageHandover", entityId: record._id })
    .sort({ createdAt: -1, _id: -1 })
    .select({ action: 1, reason: 1, previousVersion: 1, createdAt: 1 })
    .session(session ?? null)
    .lean<AuditEntryLean[]>();
  return {
    ...serializeBase(record),
    items: record.items.map(serializeLine),
    auditLogs: serializeAudit(auditEntries),
  };
}

export async function getHandedOverQuantitiesForSales(
  driverSaleIds: readonly Types.ObjectId[],
  session?: mongoose.ClientSession,
) {
  const totals = new Map<string, string>();
  if (!driverSaleIds.length) return totals;

  const handovers = await DamageHandover.find({
    status: "recorded",
    "items.driverSaleId": { $in: driverSaleIds },
  })
    .select({ items: 1 })
    .session(session ?? null)
    .lean<{ items: { driverSaleId: Types.ObjectId; productId: Types.ObjectId; quantity: Types.Decimal128 }[] }[]>();

  for (const handover of handovers) {
    for (const line of handover.items) {
      const key = `${line.driverSaleId.toString()}:${line.productId.toString()}`;
      const existing = totals.get(key) ?? "0";
      totals.set(key, addDecimals(existing, decimalToText(line.quantity)));
    }
  }
  return totals;
}

export async function listHandoversForSale(
  driverSaleId: Types.ObjectId,
  session?: mongoose.ClientSession,
) {
  const handovers = await DamageHandover.find({
    "items.driverSaleId": driverSaleId,
  })
    .sort({ businessDate: -1, createdAt: -1, _id: -1 })
    .select({ handoverNumber: 1, businessDate: 1, supplierId: 1, supplierName: 1, status: 1, totalCreditMinor: 1, items: 1 })
    .session(session ?? null)
    .lean<Pick<DamageHandoverLean, "_id" | "handoverNumber" | "businessDate" | "supplierId" | "supplierName" | "status" | "totalCreditMinor" | "items">[]>();

  return handovers.map(handover => {
    const matched = handover.items.filter(item => item.driverSaleId.equals(driverSaleId));
    return {
      id: handover._id.toString(),
      handoverNumber: handover.handoverNumber,
      businessDate: handover.businessDate,
      supplierId: handover.supplierId.toString(),
      supplierName: handover.supplierName,
      status: handover.status,
      creditMinor: sumMinorAmounts(matched.map(item => item.creditMinor)),
      items: matched.map(item => ({
        productId: item.productId.toString(),
        productName: item.productName,
        quantity: decimalToText(item.quantity),
        creditMinor: item.creditMinor,
      })),
    };
  });
}

async function existingCreateResult(input: DamageHandoverCreateInput, session?: mongoose.ClientSession) {
  const existing = await DamageHandover.findOne({ idempotencyKey: input.idempotencyKey })
    .session(session ?? null)
    .lean<DamageHandoverLean>();
  if (!existing) return null;

  const matches = handoverMatchesCreateInput(
    {
      businessDate: existing.businessDate,
      supplierId: existing.supplierId.toString(),
      reference: existing.reference ?? "",
      notes: existing.notes ?? "",
      items: existing.items.map(item => ({
        driverSaleId: item.driverSaleId.toString(),
        productId: item.productId.toString(),
        quantity: decimalToText(item.quantity),
        creditMinor: item.creditMinor,
      })),
    },
    input,
  );
  if (!matches) {
    throw new ApiError(409, "CONFLICT", "This damage handover request ID has already been used.");
  }
  return serializeDetail(existing, session);
}

export async function listPendingDamage(options: PendingDamageListOptions) {
  const filter: Record<string, unknown> = {
    status: "finalized",
    items: { $elemMatch: {
      damagedQuantity: { $gt: Types.Decimal128.fromString("0") },
      ...(options.productId ? { productId: new Types.ObjectId(options.productId) } : {}),
    } },
  };
  if (options.driverId) filter.driverId = new Types.ObjectId(options.driverId);
  if (options.startDate || options.endDate) {
    const range: Record<string, string> = {};
    if (options.startDate) range.$gte = options.startDate;
    if (options.endDate) range.$lte = options.endDate;
    filter.businessDate = range;
  }

  const sales = await DriverSale.find(filter)
    .sort({ businessDate: 1, createdAt: 1, _id: 1 })
    .select({ dispatchNumber: 1, businessDate: 1, driverId: 1, driverName: 1, currency: 1, status: 1, items: 1 })
    .lean<SaleDamageLean[]>();

  const saleIds = sales.map(sale => sale._id);
  const handedOverMap = await getHandedOverQuantitiesForSales(saleIds);

  const pending: {
    driverSaleId: string;
    dispatchNumber: string;
    dispatchBusinessDate: string;
    driverId: string;
    driverName: string;
    productId: string;
    productName: string;
    unit: string | null;
    piecesPerCrate: number | null;
    saleUnitPriceMinor: number;
    damagedQuantity: string;
    handedOverQuantity: string;
    remainingQuantity: string;
    damageReturnAmountMinor: number;
  }[] = [];
  let total = 0;
  const start = (options.page - 1) * options.limit;

  for (const sale of sales) {
    for (const line of sale.items) {
      if (options.productId && line.productId.toString() !== options.productId) continue;
      const damagedQuantity = decimalToText(line.damagedQuantity);
      if (compareDecimals(damagedQuantity, "0") <= 0) continue;
      const key = `${sale._id.toString()}:${line.productId.toString()}`;
      const handedOverQuantity = handedOverMap.get(key) ?? "0";
      if (compareDecimals(handedOverQuantity, damagedQuantity) >= 0) continue;
      const index = total++;
      if (index < start || pending.length >= options.limit) continue;
      const remainingQuantity = subtractDecimals(
        damagedQuantity,
        handedOverQuantity,
        "Handed-over quantity exceeds damaged quantity.",
      );
      pending.push({
        driverSaleId: sale._id.toString(),
        dispatchNumber: sale.dispatchNumber,
        dispatchBusinessDate: sale.businessDate,
        driverId: sale.driverId.toString(),
        driverName: sale.driverName,
        productId: line.productId.toString(),
        productName: line.productName,
        unit: line.unit ?? null,
        piecesPerCrate: line.piecesPerCrate ?? null,
        saleUnitPriceMinor: line.saleUnitPriceMinor,
        damagedQuantity,
        handedOverQuantity,
        remainingQuantity,
        damageReturnAmountMinor: line.damageReturnAmountMinor ?? 0,
      });
    }
  }

  return {
    data: pending,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit),
    },
  };
}

export async function listDamageHandovers(options: DamageHandoverListOptions) {
  const filter: Record<string, unknown> = {};
  if (options.supplierId) filter.supplierId = new Types.ObjectId(options.supplierId);
  if (options.status !== "all") filter.status = options.status;
  if (options.startDate || options.endDate) {
    const range: Record<string, string> = {};
    if (options.startDate) range.$gte = options.startDate;
    if (options.endDate) range.$lte = options.endDate;
    filter.businessDate = range;
  }

  const [records, total] = await Promise.all([
    DamageHandover.find(filter)
      .sort({ businessDate: -1, createdAt: -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .lean<DamageHandoverLean[]>(),
    DamageHandover.countDocuments(filter),
  ]);

  return {
    data: records.map(serializeBase),
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit),
    },
  };
}

export async function getDamageHandover(id: string) {
  const record = await DamageHandover.findById(new Types.ObjectId(id)).lean<DamageHandoverLean>();
  if (!record) throw new ApiError(404, "NOT_FOUND", "Damage handover not found.");
  return serializeDetail(record);
}

export async function getDamageHandoverByRequest(key: string) {
  const record = await DamageHandover.findOne({ idempotencyKey: key }).lean<DamageHandoverLean>();
  if (!record) throw new ApiError(404, "NOT_FOUND", "Damage handover not found.");
  return serializeDetail(record);
}

export async function createDamageHandover(input: DamageHandoverCreateInput) {
  const previous = await existingCreateResult(input);
  if (previous) return previous;

  const supplierObjectId = new Types.ObjectId(input.supplierId);
  const saleObjectIds = [...new Set(input.items.map(item => item.driverSaleId))].map(id => new Types.ObjectId(id));

  try {
    return await mongoose.connection.transaction(async session => {
      const existing = await existingCreateResult(input, session);
      if (existing) return existing;

      // Serialize concurrent damage handovers so two requests cannot hand over the same damaged stock.
      const counter = await Counter.findOneAndUpdate(
        { _id: "damageHandover" },
        { $inc: { sequence: 1 } },
        { upsert: true, returnDocument: "after", session },
      );

      // Keep transaction reads sequential on their shared session.
      const supplier = await Supplier.findById(supplierObjectId)
        .session(session)
        .lean<{ _id: Types.ObjectId; name: string; active: boolean }>();
      if (!supplier?.active) throw invalidInput("Choose an active supplier.");

      const sales = await DriverSale.find({ _id: { $in: saleObjectIds } })
        .session(session)
        .lean<SaleDamageLean[]>();
      const saleMap = new Map(sales.map(sale => [sale._id.toString(), sale]));

      const handedOverMap = await getHandedOverQuantitiesForSales(saleObjectIds, session);
      const account = await SupplierCreditBalance.findById(supplierObjectId).session(session);
      const priorBalance = account?.balanceMinor ?? 0;

      const items: HandoverItemLean[] = input.items.map(item => {
        const sale = saleMap.get(item.driverSaleId);
        if (!sale) throw invalidInput("One or more referenced driver dispatches were not found.");
        if (sale.status !== "finalized") {
          throw invalidInput(`Dispatch ${sale.dispatchNumber} must be finalized before handing over damaged returns.`);
        }
        if (sale.currency !== "INR") {
          throw invalidInput(`Dispatch ${sale.dispatchNumber} must use INR.`);
        }
        const line = sale.items.find(entry => entry.productId.toString() === item.productId);
        if (!line) {
          throw invalidInput(`Product not found on dispatch ${sale.dispatchNumber}.`);
        }
        const damagedQuantity = decimalToText(line.damagedQuantity);
        if (compareDecimals(damagedQuantity, "0") <= 0) {
          throw invalidInput(`${line.productName} on ${sale.dispatchNumber} has no damaged returns to hand over.`);
        }
        const key = `${sale._id.toString()}:${line.productId.toString()}`;
        const alreadyHandedOver = handedOverMap.get(key) ?? "0";
        const nextHandedOver = addDecimals(alreadyHandedOver, item.quantity);
        if (compareDecimals(nextHandedOver, damagedQuantity) > 0) {
          const remaining = compareDecimals(alreadyHandedOver, damagedQuantity) >= 0
            ? "0"
            : subtractDecimals(damagedQuantity, alreadyHandedOver);
          throw new ApiError(
            409,
            "CONFLICT",
            `Only ${remaining} damaged ${line.piecesPerCrate != null ? "pcs" : (line.unit ?? "units")} of ${line.productName} remain on ${sale.dispatchNumber}.`,
          );
        }
        handedOverMap.set(key, nextHandedOver);

        return {
          driverSaleId: sale._id,
          dispatchNumber: sale.dispatchNumber,
          dispatchBusinessDate: sale.businessDate,
          driverId: sale.driverId,
          driverName: sale.driverName,
          productId: line.productId,
          productName: line.productName,
          unit: line.unit ?? undefined,
          piecesPerCrate: line.piecesPerCrate ?? null,
          quantity: Types.Decimal128.fromString(item.quantity),
          creditMinor: item.creditMinor,
        };
      });

      const totalCreditMinor = sumMinorAmounts(items.map(item => item.creditMinor));
      const balanceAfterMinor = sumMinorAmounts([priorBalance, totalCreditMinor]);

      if (!account) {
        await SupplierCreditBalance.create(
          [{ _id: supplier._id, balanceMinor: balanceAfterMinor }],
          { session },
        );
      } else if (balanceAfterMinor !== priorBalance) {
        account.balanceMinor = balanceAfterMinor;
        await account.save({ session });
      }

      const handoverNumber = `HND-${String(counter!.sequence).padStart(6, "0")}`;
      const [created] = await DamageHandover.create(
        [{
          businessDate: input.businessDate,
          handoverNumber,
          idempotencyKey: input.idempotencyKey,
          supplierId: supplier._id,
          supplierName: supplier.name,
          currency: "INR",
          items,
          totalCreditMinor,
          creditBalanceAfterMinor: balanceAfterMinor,
          ...(input.reference ? { reference: input.reference } : {}),
          ...(input.notes ? { notes: input.notes } : {}),
          status: "recorded",
        }],
        { session },
      );

      return serializeDetail(created.toObject() as DamageHandoverLean, session);
    });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      const existing = await existingCreateResult(input);
      if (existing) return existing;
    }
    throw error;
  }
}

export async function cancelDamageHandover(id: string, input: DamageHandoverCancelInput) {
  const handoverObjectId = new Types.ObjectId(id);

  return mongoose.connection.transaction(async session => {
    const handover = await DamageHandover.findById(handoverObjectId).session(session);
    if (!handover) throw new ApiError(404, "NOT_FOUND", "Damage handover not found.");
    if (handover.status === "cancelled") {
      throw new ApiError(409, "CONFLICT", "This damage handover is already cancelled.");
    }
    if (input.version !== undefined && (handover.__v ?? 0) !== input.version) {
      throw new ApiError(409, "CONFLICT", "This damage handover changed. Refresh it and try again.");
    }

    if (handover.totalCreditMinor > 0) {
      const account = await SupplierCreditBalance.findById(handover.supplierId).session(session);
      const currentBalance = account?.balanceMinor ?? 0;
      if (currentBalance < handover.totalCreditMinor) {
        const shortfall = handover.totalCreditMinor - currentBalance;
        throw new ApiError(
          409,
          "CONFLICT",
          `Cannot cancel this handover because ₹${(shortfall / 100).toFixed(2)} of its supplier credit has already been applied to a purchase.`,
        );
      }
      account!.balanceMinor = currentBalance - handover.totalCreditMinor;
      await account!.save({ session });
    }

    const previousSnapshot = handover.toObject();
    const previousVersion = handover.__v ?? 0;

    handover.status = "cancelled";
    await handover.save({ session });

    await AuditLog.create(
      [{
        entityType: "damageHandover",
        entityId: handover._id,
        action: "cancelled",
        reason: input.reason,
        previousVersion,
        previousSnapshot,
      }],
      { session },
    );

    return serializeDetail(handover.toObject() as DamageHandoverLean, session);
  });
}
