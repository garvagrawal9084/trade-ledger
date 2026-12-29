import { connectDatabase, disconnectDatabase } from "../config/database.ts";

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
    const errorName = error instanceof Error ? error.name : "UnknownError";
    console.error(`[database] Connection check failed (${errorName}).`);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

await checkDatabase();
