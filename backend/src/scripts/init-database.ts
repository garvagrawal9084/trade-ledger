import {
  connectDatabase,
  DatabaseConfigError,
  disconnectDatabase,
} from "../config/database.ts";
import { initializeDatabaseSchema, SchemaInitializationError } from "../config/initialize-schema.ts";

async function initializeDatabase() {
  try {
    await connectDatabase();
    await initializeDatabaseSchema();
    console.log("All eight application collections are initialized.");
  } catch (error) {
    const detail =
      error instanceof DatabaseConfigError || error instanceof SchemaInitializationError
        ? error.message
        : `Initialization failed (${error instanceof Error ? error.name : "UnknownError"}).`;
    console.error(`[database] ${detail}`);
    process.exitCode = 1;
  } finally {
    try {
      await disconnectDatabase();
    } catch {
      console.error("[database] Failed to close the connection.");
      process.exitCode = 1;
    }
  }
}

await initializeDatabase();
