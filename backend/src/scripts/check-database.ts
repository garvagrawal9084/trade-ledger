import {
  connectDatabase,
  DatabaseConfigError,
  disconnectDatabase,
} from "../config/database.ts";

async function checkDatabase() {
  try {
    const mongoose = await connectDatabase();
    const database = mongoose.connection.db;

    if (!database) {
      throw new Error("Database connection is not available.");
    }

    await database.command({ ping: 1 });
    console.log("MongoDB connected successfully. Ping passed.");
  } catch (error) {
    // Connection errors may include credential or network details.
    const detail =
      error instanceof DatabaseConfigError
        ? error.message
        : `Connection check failed (${error instanceof Error ? error.name : "UnknownError"}).`;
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

await checkDatabase();
