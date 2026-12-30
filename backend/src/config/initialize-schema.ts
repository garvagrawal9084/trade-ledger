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

function previousPurchaseValidator(validator: ReturnType<typeof createCollectionValidator>) {
  const previous = structuredClone(validator);
  delete previous.$jsonSchema.properties?.suppliers;
  delete previous.$jsonSchema.properties?.items?.items?.properties?.supplierId;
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
    if (name === "purchases" && current && isDeepStrictEqual(current.options?.validator, previousPurchaseValidator(validator)) &&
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
