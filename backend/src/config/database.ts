import mongoose from "mongoose";

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  const databaseName = process.env.MONGODB_DB_NAME;

  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) {
    throw new DatabaseConfigError(
      "MONGODB_URI must contain a MongoDB connection string.",
    );
  }

  if (!databaseName) {
    throw new DatabaseConfigError("MONGODB_DB_NAME must be configured.");
  }

  return mongoose.connect(uri, {
    dbName: databaseName,
    serverSelectionTimeoutMS: 6000,
    connectTimeoutMS: 5000,
    waitQueueTimeoutMS: 4000,
    retryReads: true,
    maxPoolSize: 10,
    autoCreate: false,
    autoIndex: false,
    bufferCommands: false,
  });
}

let pendingConnection: ReturnType<typeof connectDatabase> | undefined;

export async function ensureDatabaseConnected() {
  if (mongoose.connection.readyState === 1) return;

  pendingConnection ??= connectDatabase().finally(() => {
    pendingConnection = undefined;
  });

  await pendingConnection;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
