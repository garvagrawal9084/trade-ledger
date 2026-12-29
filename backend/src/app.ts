import { randomUUID } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import { errorHandler } from "./middleware/error-handler.ts";
import { createMasterDataRouter } from "./routes/master-data-routes.ts";
import { driverService } from "./services/driver-service.ts";
import { productService } from "./services/product-service.ts";
import { supplierService } from "./services/supplier-service.ts";
import { ApiError } from "./utils/api-error.ts";
import { parseDirectoryInput, parseProductInput } from "./validators/master-data.ts";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("query parser", "simple");

  app.use((request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    const resource = request.path.split("/")[1];
    if (["products", "suppliers", "drivers", "health"].includes(resource)) {
      response.locals.resource = resource;
    }
    response.setHeader("X-Request-Id", requestId);
    response.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "32kb" }));

  app.get("/health", async (_request, response) => {
    const database = mongoose.connection.db;
    if (mongoose.connection.readyState !== 1 || !database) {
      throw new ApiError(503, "DATABASE_UNAVAILABLE", "The database is temporarily unavailable.");
    }
    await database.command({ ping: 1 });
    response.json({ data: { status: "ok", database: "connected" } });
  });

  app.use("/products", createMasterDataRouter(productService, parseProductInput));
  app.use("/suppliers", createMasterDataRouter(supplierService, parseDirectoryInput));
  app.use("/drivers", createMasterDataRouter(driverService, parseDirectoryInput));

  app.use(() => {
    throw new ApiError(404, "NOT_FOUND", "Endpoint not found.");
  });
  app.use(errorHandler);

  return app;
}
