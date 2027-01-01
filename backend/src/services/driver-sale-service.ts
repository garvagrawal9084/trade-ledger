import mongoose, { Types } from "mongoose";
import { Area, AuditLog, Counter, Driver, DriverSale, Product } from "../models/index.ts";
import { decimalsAddTo } from "../models/fields.ts";
import { ApiError, invalidInput } from "../utils/api-error.ts";
import {
  addDecimals,
  calculateDispatchLine,
  calculateSettledLine,
  compareDecimals,
  dispatchMatchesCreateInput,
  normalizeDecimalQuantity,
  subtractDecimals,
  sumMinorAmounts,
  type DriverSaleCancelInput,
  type DriverSaleCreateInput,
  type DriverSaleEditInput,
  type DriverSaleListOptions,
  type DriverSaleSettleInput,
} from "../utils/driver-sale-calculation.ts";
import {
  getHandedOverQuantitiesForSales,
  listHandoversForSale,
} from "./damage-handover-service.ts";

type DriverSaleLineLean = {
  productId: Types.ObjectId;
  productName: string;
  unit?: string | null;
  piecesPerCrate?: number | null;
  crateCount?: number | null;
  loosePieces?: number | null;
  saleUnitPriceMinor: number;
  dispatchedQuantity: Types.Decimal128;
  returnedQuantity?: Types.Decimal128 | null;
  damagedQuantity?: Types.Decimal128 | null;
  soldQuantity?: Types.Decimal128 | null;
  grossAmountMinor: number | null;
  returnAmountMinor?: number | null;
  damageReturnAmountMinor?: number | null;
  netSalesAmountMinor?: number | null;
};

type DriverSaleLean = {
  _id: Types.ObjectId;
  businessDate: string;
  dispatchNumber: string;
  driverId: Types.ObjectId;
  driverName: string;
  areaId?: Types.ObjectId | null;
  areaName?: string | null;
  currency: string;
  items: DriverSaleLineLean[];
  grossTotalMinor: number | null;
  returnTotalMinor: number | null;
  damageReturnTotalMinor?: number | null;
  netSalesTotalMinor: number | null;
  status: "draft" | "dispatched" | "finalized" | "cancelled";
  __v?: number;
  createdAt: Date;
  updatedAt: Date;
};

type AuditEntryLean = {
  _id: Types.ObjectId;
  action: "corrected" | "cancelled";
  reason: string;
  previousVersion: number;
  previousSnapshot?: Record<string, unknown>;
  createdAt: Date;
};

const zeroDecimal = Types.Decimal128.fromString("0");

function decimalToText(value: Types.Decimal128 | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  try {
    return normalizeDecimalQuantity(value.toString());
  } catch {
    return value.toString();
  }
}

function resolveCrateDispatchQuantity(
  productName: string,
  piecesPerCrate: number | null | undefined,
  item: { crateCount: number | null; loosePieces: number | null; dispatchedQuantity: string | null },
) {
  if (item.crateCount !== null) {
    if (piecesPerCrate == null) {
      throw invalidInput(`${productName} is not configured as a crate product.`);
    }
    const loosePieces = item.loosePieces ?? 0;
    const totalPieces = BigInt(item.crateCount) * BigInt(piecesPerCrate) + BigInt(loosePieces);
    if (totalPieces <= 0n) {
      throw invalidInput(`Enter at least one crate or loose piece for ${productName}.`);
    }
    const delivered = totalPieces.toString();
    if (
      item.dispatchedQuantity !== null &&
      !decimalsAddTo(
        Types.Decimal128.fromString(delivered),
        zeroDecimal,
        Types.Decimal128.fromString(item.dispatchedQuantity),
      )
    ) {
      throw invalidInput(
        `Submitted quantity for ${productName} does not match crates × pieces per crate + loose pieces.`,
      );
    }
    return {
      dispatchedQuantity: delivered,
      piecesPerCrate,
      crateCount: item.crateCount,
      loosePieces,
    };
  }
  return {
    dispatchedQuantity: item.dispatchedQuantity!,
    piecesPerCrate: null as number | null,
    crateCount: null as number | null,
    loosePieces: null as number | null,
  };
}

function serializeBase(record: DriverSaleLean) {
  return {
    id: record._id.toString(),
    dispatchNumber: record.dispatchNumber,
    businessDate: record.businessDate,
    driverId: record.driverId.toString(),
    driverName: record.driverName,
    areaId: record.areaId ? record.areaId.toString() : null,
    areaName: record.areaName ?? null,
    currency: record.currency,
    status: record.status,
    itemCount: record.items.length,
    grossTotalMinor: record.grossTotalMinor ?? null,
    returnTotalMinor: record.returnTotalMinor ?? null,
    damageReturnTotalMinor: record.damageReturnTotalMinor ?? null,
    netSalesTotalMinor: record.netSalesTotalMinor ?? null,
    version: record.__v ?? 0,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function serializeLine(
  line: DriverSaleLineLean,
  handedOverQuantity = "0",
) {
  const damagedText = decimalToText(line.damagedQuantity);
  const remainingDamageQuantity =
    damagedText === null
      ? null
      : compareDecimals(handedOverQuantity, damagedText) >= 0
        ? "0"
        : subtractDecimals(damagedText, handedOverQuantity);

  return {
    productId: line.productId.toString(),
    productName: line.productName,
    unit: line.unit ?? null,
    piecesPerCrate: line.piecesPerCrate ?? null,
    crateCount: line.crateCount ?? null,
    loosePieces: line.loosePieces ?? null,
    saleUnitPriceMinor: line.saleUnitPriceMinor,
    dispatchedQuantity: decimalToText(line.dispatchedQuantity) ?? "0",
    returnedQuantity: decimalToText(line.returnedQuantity),
    damagedQuantity: damagedText,
    soldQuantity: decimalToText(line.soldQuantity),
    grossAmountMinor: line.grossAmountMinor ?? null,
    returnAmountMinor: line.returnAmountMinor ?? null,
    damageReturnAmountMinor: line.damageReturnAmountMinor ?? null,
    netSalesAmountMinor: line.netSalesAmountMinor ?? null,
    handedOverQuantity,
    remainingDamageQuantity,
  };
}

export async function listReportSales(startDate: string, endDate: string) {
  const sales = await DriverSale.find({ businessDate: { $gte: startDate, $lte: endDate } })
    .sort({ businessDate: 1, createdAt: 1, _id: 1 }).lean<DriverSaleLean[]>();
  return sales.map(sale => ({ ...serializeBase(sale), items: sale.items.map(line => serializeLine(line)) }));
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

async function serializeDetail(record: DriverSaleLean, session?: mongoose.ClientSession) {
  const auditQuery = AuditLog.find({ entityType: "driverSale", entityId: record._id })
    .sort({ createdAt: -1, _id: -1 })
    .select({ action: 1, reason: 1, previousVersion: 1, createdAt: 1 })
    .session(session ?? null)
    .lean<AuditEntryLean[]>();

  // Reuse the handover rows already needed by the detail screen to calculate quantities.
  const handoverQuery = () => listHandoversForSale(record._id, session);
  const [auditEntries, handovers] = session
    ? [await auditQuery, await handoverQuery()] as const
    : await Promise.all([auditQuery, handoverQuery()]);
  const handedOverMap = new Map<string, string>();
  for (const handover of handovers) {
    if (handover.status !== "recorded") continue;
    for (const item of handover.items) {
      handedOverMap.set(item.productId, addDecimals(handedOverMap.get(item.productId) ?? "0", item.quantity));
    }
  }

  return {
    ...serializeBase(record),
    items: record.items.map(line =>
      serializeLine(
        line,
        handedOverMap.get(line.productId.toString()) ?? "0",
      ),
    ),
    handovers,
    auditLogs: serializeAudit(auditEntries),
  };
}

function snapshotCreateSource(
  record: DriverSaleLean,
  earliestAudit: AuditEntryLean | null,
): {
  businessDate: string;
  driverId: string;
  areaId: string | null;
  items: {
    productId: string;
    dispatchedQuantity: string;
    crateCount: number | null;
    loosePieces: number | null;
    saleUnitPriceMinor: number;
  }[];
} | null {
  if (!earliestAudit) {
    return {
      businessDate: record.businessDate,
      driverId: record.driverId.toString(),
      areaId: record.areaId ? record.areaId.toString() : null,
      items: record.items.map(line => ({
        productId: line.productId.toString(),
        dispatchedQuantity: line.dispatchedQuantity.toString(),
        crateCount: line.crateCount ?? null,
        loosePieces: line.loosePieces ?? null,
        saleUnitPriceMinor: line.saleUnitPriceMinor,
      })),
    };
  }

  const snapshot = earliestAudit.previousSnapshot;
  if (!snapshot || earliestAudit.previousVersion !== 0) return null;
  if (
    typeof snapshot.businessDate !== "string" ||
    snapshot.driverId == null ||
    !Array.isArray(snapshot.items)
  ) {
    return null;
  }

  const items: {
    productId: string;
    dispatchedQuantity: string;
    crateCount: number | null;
    loosePieces: number | null;
    saleUnitPriceMinor: number;
  }[] = [];
  for (const entry of snapshot.items) {
    if (!entry || typeof entry !== "object") return null;
    const row = entry as Record<string, unknown>;
    if (
      row.productId == null ||
      row.dispatchedQuantity == null ||
      typeof row.saleUnitPriceMinor !== "number"
    ) {
      return null;
    }
    items.push({
      productId: String(row.productId),
      dispatchedQuantity: String(row.dispatchedQuantity),
      crateCount: typeof row.crateCount === "number" ? row.crateCount : null,
      loosePieces: typeof row.loosePieces === "number" ? row.loosePieces : null,
      saleUnitPriceMinor: row.saleUnitPriceMinor,
    });
  }

  return {
    businessDate: snapshot.businessDate,
    driverId: String(snapshot.driverId),
    areaId: snapshot.areaId == null ? null : String(snapshot.areaId),
    items,
  };
}

async function existingCreateResult(input: DriverSaleCreateInput, session?: mongoose.ClientSession) {
  const existing = await DriverSale.findOne({ idempotencyKey: input.idempotencyKey })
    .session(session ?? null)
    .lean<DriverSaleLean>();
  if (!existing) return null;

  const earliestAudit =
    (existing.__v ?? 0) > 0 || existing.status !== "dispatched"
      ? await AuditLog.findOne({ entityType: "driverSale", entityId: existing._id })
        .sort({ previousVersion: 1, createdAt: 1, _id: 1 })
        .session(session ?? null)
        .lean<AuditEntryLean>()
      : null;

  const original = snapshotCreateSource(existing, earliestAudit);
  if (!original || !dispatchMatchesCreateInput(original, input)) {
    throw new ApiError(409, "CONFLICT", "This dispatch request ID has already been used.");
  }

  return serializeDetail(existing, session);
}

export async function listDriverSales(options: DriverSaleListOptions) {
  const filter: Record<string, unknown> = {};
  if (options.driverId) filter.driverId = new Types.ObjectId(options.driverId);
  if (options.areaId) filter.areaId = new Types.ObjectId(options.areaId);
  if (options.status !== "all") filter.status = options.status;
  if (options.businessDate) filter.businessDate = options.businessDate;

  const [records, total] = await Promise.all([
    DriverSale.find(filter)
      .sort({ businessDate: -1, createdAt: -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .lean<DriverSaleLean[]>(),
    DriverSale.countDocuments(filter),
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

export async function getDriverSale(id: string) {
  const record = await DriverSale.findById(new Types.ObjectId(id)).lean<DriverSaleLean>();
  if (!record) throw new ApiError(404, "NOT_FOUND", "Dispatch invoice not found.");
  return serializeDetail(record);
}

export async function getDriverSaleByRequest(key: string) {
  const record = await DriverSale.findOne({ idempotencyKey: key }).lean<DriverSaleLean>();
  if (!record) throw new ApiError(404, "NOT_FOUND", "Dispatch invoice not found.");
  return serializeDetail(record);
}

export async function createDriverSale(input: DriverSaleCreateInput) {
  const previous = await existingCreateResult(input);
  if (previous) return previous;

  const driverObjectId = new Types.ObjectId(input.driverId);
  const areaObjectId = new Types.ObjectId(input.areaId);
  const productObjectIds = input.items.map(item => new Types.ObjectId(item.productId));

  try {
    return await mongoose.connection.transaction(async session => {
      const existing = await existingCreateResult(input, session);
      if (existing) return existing;

      // Keep transaction queries sequential per session while batching lookups.
      const driver = await Driver.findById(driverObjectId)
        .session(session)
        .lean<{ _id: Types.ObjectId; name: string; active: boolean }>();
      if (!driver?.active) throw invalidInput("Choose an active delivery driver.");

      const area = await Area.findById(areaObjectId)
        .session(session)
        .lean<{ _id: Types.ObjectId; name: string; active: boolean }>();
      if (!area?.active) throw invalidInput("Choose an active selling area.");

      const products = await Product.find({ _id: { $in: productObjectIds }, active: true })
        .session(session)
        .lean<{ _id: Types.ObjectId; name: string; unit?: string | null; piecesPerCrate?: number | null; currency: string }[]>();
      const productMap = new Map(products.map(product => [product._id.toString(), product]));

      const lines = input.items.map(item => {
        const product = productMap.get(item.productId);
        if (!product) throw invalidInput("Choose active products from the catalog.");
        if (product.currency !== "INR") throw invalidInput("Dispatch currency must be INR.");

        const resolved = resolveCrateDispatchQuantity(product.name, product.piecesPerCrate, item);
        let calculated: ReturnType<typeof calculateDispatchLine>;
        try {
          calculated = calculateDispatchLine(resolved.dispatchedQuantity, item.saleUnitPriceMinor);
        } catch (error) {
          throw invalidInput(error instanceof Error ? error.message : "Invalid dispatch line amount.");
        }
        return {
          productId: product._id,
          productName: product.name,
          ...(product.unit ? { unit: product.unit } : {}),
          piecesPerCrate: resolved.piecesPerCrate,
          crateCount: resolved.crateCount,
          loosePieces: resolved.loosePieces,
          saleUnitPriceMinor: item.saleUnitPriceMinor,
          dispatchedQuantity: Types.Decimal128.fromString(calculated.dispatchedQuantity),
          returnedQuantity: null,
          damagedQuantity: null,
          soldQuantity: null,
          grossAmountMinor: calculated.grossAmountMinor,
          returnAmountMinor: null,
          damageReturnAmountMinor: null,
          netSalesAmountMinor: null,
        };
      });

      const grossTotalMinor = sumMinorAmounts(lines.map(line => line.grossAmountMinor));
      const counter = await Counter.findOneAndUpdate(
        { _id: "driverDispatch" },
        { $inc: { sequence: 1 } },
        { upsert: true, returnDocument: "after", session },
      );
      const dispatchNumber = `DSP-${String(counter!.sequence).padStart(6, "0")}`;

      const [created] = await DriverSale.create(
        [{
          businessDate: input.businessDate,
          dispatchNumber,
          idempotencyKey: input.idempotencyKey,
          driverId: driver._id,
          driverName: driver.name,
          areaId: area._id,
          areaName: area.name,
          currency: "INR",
          items: lines,
          grossTotalMinor,
          returnTotalMinor: null,
          damageReturnTotalMinor: null,
          netSalesTotalMinor: null,
          status: "dispatched",
        }],
        { session },
      );

      const createdObject = created.toObject() as DriverSaleLean;
      return {
        ...serializeBase(createdObject),
        items: createdObject.items.map(line => serializeLine(line)),
        handovers: [],
        auditLogs: [],
      };
    });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      const existing = await existingCreateResult(input);
      if (existing) return existing;
    }
    throw error;
  }
}

export async function settleDriverSale(id: string, input: DriverSaleSettleInput) {
  const saleObjectId = new Types.ObjectId(id);

  return mongoose.connection.transaction(async session => {
    const sale = await DriverSale.findById(saleObjectId).session(session);
    if (!sale) throw new ApiError(404, "NOT_FOUND", "Dispatch invoice not found.");
    if (sale.status === "cancelled") {
      throw new ApiError(409, "CONFLICT", "Cancelled dispatch invoices cannot be settled.");
    }
    if (sale.status === "finalized") {
      throw new ApiError(409, "CONFLICT", "This invoice is already finalized. Use Edit to make corrections.");
    }
    if (sale.status !== "dispatched") {
      throw new ApiError(409, "CONFLICT", "Only dispatched records can be settled.");
    }
    if ((sale.__v ?? 0) !== input.version) {
      throw new ApiError(409, "CONFLICT", "This dispatch changed. Refresh it and try again.");
    }

    const settleMap = new Map(input.items.map(item => [item.productId, item]));
    if (settleMap.size !== sale.items.length) {
      throw invalidInput("Confirm the returned quantity for every dispatched product.");
    }

    const nextItems = sale.items.map(line => {
      const productId = line.productId.toString();
      const entry = settleMap.get(productId);
      if (!entry) {
        throw invalidInput(`Enter the returned quantity for ${line.productName}.`);
      }

      let calculated: ReturnType<typeof calculateSettledLine>;
      try {
        calculated = calculateSettledLine(
          line.dispatchedQuantity.toString(),
          entry.returnedQuantity,
          line.saleUnitPriceMinor,
          entry.damagedQuantity,
        );
      } catch (error) {
        throw invalidInput(
          error instanceof Error ? error.message : `Invalid return quantity for ${line.productName}.`,
        );
      }

      return {
        productId: line.productId,
        productName: line.productName,
        ...(line.unit ? { unit: line.unit } : {}),
        piecesPerCrate: line.piecesPerCrate ?? null,
        crateCount: line.crateCount ?? null,
        loosePieces: line.loosePieces ?? null,
        saleUnitPriceMinor: line.saleUnitPriceMinor,
        dispatchedQuantity: Types.Decimal128.fromString(calculated.dispatchedQuantity),
        returnedQuantity: Types.Decimal128.fromString(calculated.returnedQuantity),
        damagedQuantity: Types.Decimal128.fromString(calculated.damagedQuantity),
        soldQuantity: Types.Decimal128.fromString(calculated.soldQuantity),
        grossAmountMinor: calculated.grossAmountMinor,
        returnAmountMinor: calculated.returnAmountMinor,
        damageReturnAmountMinor: calculated.damageReturnAmountMinor,
        netSalesAmountMinor: calculated.netSalesAmountMinor,
      };
    });

    sale.set("items", nextItems);
    sale.grossTotalMinor = sumMinorAmounts(nextItems.map(line => line.grossAmountMinor));
    sale.returnTotalMinor = sumMinorAmounts(nextItems.map(line => line.returnAmountMinor));
    sale.damageReturnTotalMinor = sumMinorAmounts(nextItems.map(line => line.damageReturnAmountMinor));
    sale.netSalesTotalMinor = sumMinorAmounts(nextItems.map(line => line.netSalesAmountMinor));
    sale.status = "finalized";
    await sale.save({ session });

    return serializeDetail(sale.toObject() as DriverSaleLean, session);
  });
}

export async function editDriverSale(id: string, input: DriverSaleEditInput) {
  const saleObjectId = new Types.ObjectId(id);

  return mongoose.connection.transaction(async session => {
    const sale = await DriverSale.findById(saleObjectId).session(session);
    if (!sale) throw new ApiError(404, "NOT_FOUND", "Dispatch invoice not found.");
    if (sale.status === "cancelled") {
      throw new ApiError(409, "CONFLICT", "Cancelled dispatch invoices cannot be edited.");
    }
    if (sale.status !== "dispatched" && sale.status !== "finalized") {
      throw new ApiError(409, "CONFLICT", "This dispatch record cannot be edited.");
    }
    if ((sale.__v ?? 0) !== input.version) {
      throw new ApiError(409, "CONFLICT", "This invoice changed. Refresh it and try again.");
    }

    if (sale.status === "finalized" && !input.reason) {
      throw invalidInput("Enter a reason for editing this finalized invoice.");
    }

    const previousSnapshot = sale.toObject();
    const previousVersion = sale.__v ?? 0;
    const handedOverMap = await getHandedOverQuantitiesForSales([sale._id], session);

    const nextProductIds = new Set(input.items.map(item => item.productId));
    for (const line of sale.items) {
      const productId = line.productId.toString();
      const handedOver = handedOverMap.get(`${sale._id.toString()}:${productId}`) ?? "0";
      if (!nextProductIds.has(productId) && compareDecimals(handedOver, "0") > 0) {
        throw new ApiError(
          409,
          "CONFLICT",
          `Cannot remove ${line.productName} because ${handedOver} damaged ${line.piecesPerCrate != null ? "pcs" : (line.unit ?? "units")} have already been handed over to a supplier. Cancel the handover first.`,
        );
      }
    }

    let nextDriverId = sale.driverId;
    let nextDriverName = sale.driverName;
    if (input.driverId && input.driverId !== sale.driverId.toString()) {
      const nextDriver = await Driver.findById(new Types.ObjectId(input.driverId))
        .session(session)
        .lean<{ _id: Types.ObjectId; name: string; active: boolean }>();
      if (!nextDriver?.active) {
        throw invalidInput("Choose an active delivery driver.");
      }
      nextDriverId = nextDriver._id;
      nextDriverName = nextDriver.name;
    }

    let nextAreaId = sale.areaId ?? null;
    let nextAreaName = sale.areaName ?? null;
    if (input.areaId && input.areaId !== (sale.areaId?.toString() ?? null)) {
      const nextArea = await Area.findById(new Types.ObjectId(input.areaId))
        .session(session)
        .lean<{ _id: Types.ObjectId; name: string; active: boolean }>();
      if (!nextArea?.active) {
        throw invalidInput("Choose an active selling area.");
      }
      nextAreaId = nextArea._id;
      nextAreaName = nextArea.name;
    }

    const existingLineMap = new Map(
      sale.items.map(line => [
        line.productId.toString(),
        {
          productId: line.productId,
          productName: line.productName,
          unit: line.unit,
          piecesPerCrate: line.piecesPerCrate ?? null,
          damagedQuantity: line.damagedQuantity ?? null,
        },
      ]),
    );
    const missingProductIds = input.items
      .filter(item => !existingLineMap.has(item.productId))
      .map(item => new Types.ObjectId(item.productId));

    const addedProducts = missingProductIds.length
      ? await Product.find({ _id: { $in: missingProductIds }, active: true })
        .session(session)
        .lean<{ _id: Types.ObjectId; name: string; unit?: string | null; piecesPerCrate?: number | null; currency: string }[]>()
      : [];
    const addedProductMap = new Map(addedProducts.map(product => [product._id.toString(), product]));

    const isFinalized = sale.status === "finalized";
    const nextItems = input.items.map(item => {
      const existingLine = existingLineMap.get(item.productId);
      let productObjectId: Types.ObjectId;
      let productName: string;
      let unit: string | undefined;
      let piecesPerCrate: number | null;

      if (existingLine) {
        productObjectId = existingLine.productId;
        productName = existingLine.productName;
        unit = existingLine.unit ?? undefined;
        piecesPerCrate = existingLine.piecesPerCrate;
        if (piecesPerCrate !== null && item.crateCount === null) {
          throw invalidInput(`Enter crates and loose pieces for ${productName}.`);
        }
      } else {
        const added = addedProductMap.get(item.productId);
        if (!added) throw invalidInput("Newly added products must be active catalog items.");
        if (added.currency !== "INR") throw invalidInput("Dispatch currency must be INR.");
        productObjectId = added._id;
        productName = added.name;
        unit = added.unit ?? undefined;
        piecesPerCrate = added.piecesPerCrate ?? null;
      }

      const resolved = resolveCrateDispatchQuantity(productName, piecesPerCrate, item);

      if (!isFinalized) {
        if (item.returnedQuantity !== undefined || item.damagedQuantity !== undefined) {
          throw invalidInput("Use Settle returns to record return quantities on an open dispatch.");
        }
        let calculated: ReturnType<typeof calculateDispatchLine>;
        try {
          calculated = calculateDispatchLine(resolved.dispatchedQuantity, item.saleUnitPriceMinor);
        } catch (error) {
          throw invalidInput(error instanceof Error ? error.message : `Invalid quantities for ${productName}.`);
        }
        return {
          productId: productObjectId,
          productName,
          ...(unit ? { unit } : {}),
          piecesPerCrate: resolved.piecesPerCrate,
          crateCount: resolved.crateCount,
          loosePieces: resolved.loosePieces,
          saleUnitPriceMinor: item.saleUnitPriceMinor,
          dispatchedQuantity: Types.Decimal128.fromString(calculated.dispatchedQuantity),
          returnedQuantity: null,
          damagedQuantity: null,
          soldQuantity: null,
          grossAmountMinor: calculated.grossAmountMinor,
          returnAmountMinor: null,
          damageReturnAmountMinor: null,
          netSalesAmountMinor: null,
        };
      }

      if (item.returnedQuantity === undefined) {
        throw invalidInput(`Confirm the returned quantity for ${productName}.`);
      }

      const damagedQty =
        item.damagedQuantity ??
        (existingLine?.damagedQuantity != null ? decimalToText(existingLine.damagedQuantity)! : "0");
      const handedOver = handedOverMap.get(`${sale._id.toString()}:${item.productId}`) ?? "0";
      if (compareDecimals(damagedQty, handedOver) < 0) {
        throw new ApiError(
          409,
          "CONFLICT",
          `Damaged quantity for ${productName} cannot be less than ${handedOver} already handed over to suppliers. Cancel the handover first.`,
        );
      }

      let calculated: ReturnType<typeof calculateSettledLine>;
      try {
        calculated = calculateSettledLine(
          resolved.dispatchedQuantity,
          item.returnedQuantity,
          item.saleUnitPriceMinor,
          damagedQty,
        );
      } catch (error) {
        throw invalidInput(
          error instanceof Error ? error.message : `Invalid quantities for ${productName}.`,
        );
      }

      return {
        productId: productObjectId,
        productName,
        ...(unit ? { unit } : {}),
        piecesPerCrate: resolved.piecesPerCrate,
        crateCount: resolved.crateCount,
        loosePieces: resolved.loosePieces,
        saleUnitPriceMinor: item.saleUnitPriceMinor,
        dispatchedQuantity: Types.Decimal128.fromString(calculated.dispatchedQuantity),
        returnedQuantity: Types.Decimal128.fromString(calculated.returnedQuantity),
        damagedQuantity: Types.Decimal128.fromString(calculated.damagedQuantity),
        soldQuantity: Types.Decimal128.fromString(calculated.soldQuantity),
        grossAmountMinor: calculated.grossAmountMinor,
        returnAmountMinor: calculated.returnAmountMinor,
        damageReturnAmountMinor: calculated.damageReturnAmountMinor,
        netSalesAmountMinor: calculated.netSalesAmountMinor,
      };
    });

    sale.businessDate = input.businessDate;
    sale.driverId = nextDriverId;
    sale.driverName = nextDriverName;
    sale.areaId = nextAreaId;
    sale.areaName = nextAreaName;
    sale.set("items", nextItems);
    sale.grossTotalMinor = sumMinorAmounts(nextItems.map(line => line.grossAmountMinor));
    if (isFinalized) {
      sale.returnTotalMinor = sumMinorAmounts(nextItems.map(line => line.returnAmountMinor!));
      sale.damageReturnTotalMinor = sumMinorAmounts(nextItems.map(line => line.damageReturnAmountMinor!));
      sale.netSalesTotalMinor = sumMinorAmounts(nextItems.map(line => line.netSalesAmountMinor!));
    } else {
      sale.returnTotalMinor = null;
      sale.damageReturnTotalMinor = null;
      sale.netSalesTotalMinor = null;
    }

    sale.increment();
    await sale.save({ session });
    await AuditLog.create(
      [{
        entityType: "driverSale",
        entityId: sale._id,
        action: "corrected",
        reason: input.reason || "Updated dispatch before finalization",
        previousVersion,
        previousSnapshot,
      }],
      { session },
    );

    return serializeDetail(sale.toObject() as DriverSaleLean, session);
  });
}

export async function cancelDriverSale(id: string, input: DriverSaleCancelInput) {
  const saleObjectId = new Types.ObjectId(id);

  return mongoose.connection.transaction(async session => {
    const sale = await DriverSale.findById(saleObjectId).session(session);
    if (!sale) throw new ApiError(404, "NOT_FOUND", "Dispatch invoice not found.");
    if (sale.status === "cancelled") {
      throw new ApiError(409, "CONFLICT", "This dispatch invoice is already cancelled.");
    }
    if (input.version !== undefined && (sale.__v ?? 0) !== input.version) {
      throw new ApiError(409, "CONFLICT", "This invoice changed. Refresh it and try again.");
    }

    const handedOverMap = await getHandedOverQuantitiesForSales([sale._id], session);
    if ([...handedOverMap.values()].some(qty => compareDecimals(qty, "0") > 0)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Cancel the linked supplier damage handover(s) before cancelling this dispatch invoice.",
      );
    }

    const previousSnapshot = sale.toObject();
    const previousVersion = sale.__v ?? 0;

    sale.status = "cancelled";
    await sale.save({ session });

    await AuditLog.create(
      [{
        entityType: "driverSale",
        entityId: sale._id,
        action: "cancelled",
        reason: input.reason,
        previousVersion,
        previousSnapshot,
      }],
      { session },
    );

    return serializeDetail(sale.toObject() as DriverSaleLean, session);
  });
}
