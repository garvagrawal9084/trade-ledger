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

    const current = await database.listCollections({ name }, { nameOnly: false }).next();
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
    console.log(`[database] ${name}: collection validator and indexes ready.`);
  }
}
