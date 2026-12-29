import mongoose from "mongoose";

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  const databaseName = process.env.MONGODB_DB_NAME;

  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) {
    throw new Error("MONGODB_URI must contain a MongoDB connection string.");
  }

  if (!databaseName) {
    throw new Error("MONGODB_DB_NAME must be configured.");
  }

  return mongoose.connect(uri, {
    dbName: databaseName,
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 10,
    autoCreate: false,
    autoIndex: false,
    bufferCommands: false,
  });
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
