import { randomUUID } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import { ensureDatabaseConnected } from "./config/database.ts";
import { errorHandler } from "./middleware/error-handler.ts";
import { createMasterDataRouter } from "./routes/master-data-routes.ts";
import { damageHandoverRouter } from "./routes/damage-handover-routes.ts";
import { driverSaleRouter } from "./routes/driver-sale-routes.ts";
import { paymentRouter } from "./routes/payment-routes.ts";
import { purchaseRouter } from "./routes/purchase-routes.ts";
import { analyticsRouter, reportRouter } from "./routes/report-routes.ts";
import { areaService } from "./services/area-service.ts";
import { areaProductService } from "./services/area-product-service.ts";
import { driverService } from "./services/driver-service.ts";
import { productService } from "./services/product-service.ts";
import { supplierService } from "./services/supplier-service.ts";
import { supplierProductService } from "./services/supplier-product-service.ts";
import { ApiError } from "./utils/api-error.ts";
import { parseAreaProductInput, parseAreaProductListOptions, parseDirectoryInput, parseProductInput, parseSupplierProductInput, parseSupplierProductListOptions } from "./validators/master-data.ts";

export function createApp({ connectOnRequest = false } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("query parser", "simple");

  const allowedOrigins = new Set(
    (process.env.CORS_ORIGINS ?? "http://localhost:8081,http://127.0.0.1:8081")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  app.use((request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    const resource = request.path.split("/")[1];
    if (["products", "suppliers", "drivers", "areas", "supplier-products", "area-products", "purchases", "payments", "driver-sales", "damage-handovers", "reports", "analytics", "health"].includes(resource)) {
      response.locals.resource = resource;
    }
    response.setHeader("X-Request-Id", requestId);
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  app.use((request, response, next) => {
    const origin = request.get("Origin");
    if (origin && allowedOrigins.has(origin)) {
      response.vary("Origin");
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (request.method === "OPTIONS") {
        response.sendStatus(204);
        return;
      }
    }
    next();
  });
  app.use(express.json({ limit: "32kb" }));

  app.get("/", (_request, response) => {
    response.json({ data: { service: "billing-api", status: "ok" } });
  });

  if (connectOnRequest) {
    app.use(["/health", "/products", "/suppliers", "/drivers", "/areas", "/supplier-products", "/area-products", "/purchases", "/payments", "/driver-sales", "/damage-handovers", "/reports", "/analytics"], async (_request, _response, next) => {
      await ensureDatabaseConnected();
      next();
    });
  }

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
  app.use("/areas", createMasterDataRouter(areaService, parseDirectoryInput));
  app.use("/supplier-products", createMasterDataRouter(supplierProductService, parseSupplierProductInput, parseSupplierProductListOptions));
  app.use("/area-products", createMasterDataRouter(areaProductService, parseAreaProductInput, parseAreaProductListOptions));
  app.use("/purchases", purchaseRouter);
  app.use("/payments", paymentRouter);
  app.use("/driver-sales", driverSaleRouter);
  app.use("/damage-handovers", damageHandoverRouter);
  app.use("/reports", reportRouter);
  app.use("/analytics", analyticsRouter);

  app.use(() => {
    throw new ApiError(404, "NOT_FOUND", "Endpoint not found.");
  });
  app.use(errorHandler);

  return app;
}

// Vercel imports the application and manages the HTTP listener.
const app = createApp({ connectOnRequest: true });

export default app;
