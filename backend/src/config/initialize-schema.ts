import { isDeepStrictEqual } from "node:util";
import mongoose from "mongoose";
import { createCollectionValidator } from "../models/collection-validator.ts";
import { databaseModels } from "../models/index.ts";

export class SchemaInitializationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SchemaInitializationError";
  }
}

function previousProductValidator(validator: ReturnType<typeof createCollectionValidator>) {
  const previous = structuredClone(validator);
  delete previous.$jsonSchema.properties?.piecesPerCrate;
  return previous;
}

function previousPurchaseValidators(validator: ReturnType<typeof createCollectionValidator>) {
  const withoutTradeDiscountsAndRoundOff = structuredClone(validator);
  delete withoutTradeDiscountsAndRoundOff.$jsonSchema.properties?.tradeDiscount1TotalMinor;
  delete withoutTradeDiscountsAndRoundOff.$jsonSchema.properties?.tradeDiscount2TotalMinor;
  delete withoutTradeDiscountsAndRoundOff.$jsonSchema.properties?.roundOffTotalMinor;
  delete withoutTradeDiscountsAndRoundOff.$jsonSchema.properties?.suppliers?.items?.properties?.tradeDiscount1Minor;
  delete withoutTradeDiscountsAndRoundOff.$jsonSchema.properties?.suppliers?.items?.properties?.tradeDiscount2Minor;
  delete withoutTradeDiscountsAndRoundOff.$jsonSchema.properties?.suppliers?.items?.properties?.roundOffMinor;

  const withoutCrateFields = structuredClone(withoutTradeDiscountsAndRoundOff);
  delete withoutCrateFields.$jsonSchema.properties?.items?.items?.properties?.piecesPerCrate;
  delete withoutCrateFields.$jsonSchema.properties?.items?.items?.properties?.crateCount;
  delete withoutCrateFields.$jsonSchema.properties?.items?.items?.properties?.loosePieces;

  const withoutSupplierGroups = structuredClone(withoutCrateFields);
  delete withoutSupplierGroups.$jsonSchema.properties?.suppliers;
  delete withoutSupplierGroups.$jsonSchema.properties?.items?.items?.properties?.supplierId;

  return [withoutTradeDiscountsAndRoundOff, withoutCrateFields, withoutSupplierGroups];
}

function previousDriverSaleValidators(validator: ReturnType<typeof createCollectionValidator>) {
  const withoutPhase2AndCrates = structuredClone(validator);
  delete withoutPhase2AndCrates.$jsonSchema.properties?.damageReturnTotalMinor;
  const lineProps = withoutPhase2AndCrates.$jsonSchema.properties?.items?.items?.properties;
  delete lineProps?.piecesPerCrate;
  delete lineProps?.crateCount;
  delete lineProps?.loosePieces;
  delete lineProps?.damagedQuantity;
  delete lineProps?.damageReturnAmountMinor;

  const withoutAreaFields = structuredClone(withoutPhase2AndCrates);
  delete withoutAreaFields.$jsonSchema.properties?.areaId;
  delete withoutAreaFields.$jsonSchema.properties?.areaName;

  return [withoutPhase2AndCrates, withoutAreaFields];
}

function previousAuditLogValidator(validator: ReturnType<typeof createCollectionValidator>) {
  const previous = structuredClone(validator);
  const entityType = previous.$jsonSchema.properties?.entityType as { enum?: string[] } | undefined;
  if (entityType?.enum) {
    entityType.enum = entityType.enum.filter(value => value !== "damageHandover");
  }
  return previous;
}

export async function initializeDatabaseSchema() {
  const database = mongoose.connection.db;
  if (!database) throw new SchemaInitializationError("Database connection unavailable.");

  for (const model of databaseModels) {
    const name = model.collection.name;
    const validator = createCollectionValidator(model.schema);
    const existing = await database.listCollections({ name }, { nameOnly: false }).next();

    if (!existing) {
      try {
        await database.createCollection(name, {
          validator,
          validationAction: "error",
          validationLevel: "strict",
        });
      } catch (error) {
        // Another initialization can create the collection first.
        if (!(error instanceof mongoose.mongo.MongoServerError) || error.code !== 48) {
          throw error;
        }
      }
    }

    let current = await database.listCollections({ name }, { nameOnly: false }).next();
    if (name === "products" && current && isDeepStrictEqual(current.options?.validator, previousProductValidator(validator)) &&
      (current.options?.validationAction ?? "error") === "error" && (current.options?.validationLevel ?? "strict") === "strict") {
      await database.command({ collMod: name, validator, validationAction: "error", validationLevel: "strict" });
      current = await database.listCollections({ name }, { nameOnly: false }).next();
    }
    const currentValidator = current?.options?.validator;
    if (name === "purchases" && current &&
      previousPurchaseValidators(validator).some(previous => isDeepStrictEqual(currentValidator, previous)) &&
      (current.options?.validationAction ?? "error") === "error" && (current.options?.validationLevel ?? "strict") === "strict") {
      await database.command({ collMod: name, validator, validationAction: "error", validationLevel: "strict" });
      current = await database.listCollections({ name }, { nameOnly: false }).next();
    }
    if (name === "driverSales" && current &&
      previousDriverSaleValidators(validator).some(previous => isDeepStrictEqual(currentValidator, previous)) &&
      (current.options?.validationAction ?? "error") === "error" && (current.options?.validationLevel ?? "strict") === "strict") {
      await database.command({ collMod: name, validator, validationAction: "error", validationLevel: "strict" });
      current = await database.listCollections({ name }, { nameOnly: false }).next();
    }
    if (name === "auditLogs" && current &&
      isDeepStrictEqual(currentValidator, previousAuditLogValidator(validator)) &&
      (current.options?.validationAction ?? "error") === "error" && (current.options?.validationLevel ?? "strict") === "strict") {
      await database.command({ collMod: name, validator, validationAction: "error", validationLevel: "strict" });
      current = await database.listCollections({ name }, { nameOnly: false }).next();
    }
    if (
      !current ||
      !isDeepStrictEqual(current.options?.validator, validator) ||
      (current.options?.validationAction ?? "error") !== "error" ||
      (current.options?.validationLevel ?? "strict") !== "strict"
    ) {
      throw new SchemaInitializationError(
        `Collection ${name} has a different validator. Review a schema migration before updating it.`,
      );
    }

    await model.createIndexes();
    if (name === "purchaseCredits") {
      const indexes = await database.collection(name).indexes();
      const oldIndex = indexes.find(index => index.unique && isDeepStrictEqual(index.key, { purchaseId: 1 }));
      if (oldIndex?.name) {
        try { await database.collection(name).dropIndex(oldIndex.name); }
        catch (error) {
          if (!(error instanceof mongoose.mongo.MongoServerError) || error.code !== 27) throw error;
        }
      }
    }
    console.log(`[database] ${name}: collection validator and indexes ready.`);
  }
}
