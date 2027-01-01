import { Router } from "express";
import {
  cancelDriverSale,
  createDriverSale,
  editDriverSale,
  getDriverSale,
  getDriverSaleByRequest,
  listDriverSales,
  settleDriverSale,
} from "../services/driver-sale-service.ts";
import { ApiError } from "../utils/api-error.ts";
import {
  parseDriverSaleCancelInput,
  parseDriverSaleCreateInput,
  parseDriverSaleEditInput,
  parseDriverSaleListOptions,
  parseDriverSaleSettleInput,
} from "../utils/driver-sale-calculation.ts";
import { parseRecordId, parseRequestKey } from "../validators/master-data.ts";

export const driverSaleRouter = Router();

driverSaleRouter.get("/", async (request, response) => {
  response.json(await listDriverSales(parseDriverSaleListOptions(request.query)));
});

driverSaleRouter.get("/by-request/:key", async (request, response) => {
  response.json({ data: await getDriverSaleByRequest(parseRequestKey(request.params.key)) });
});

driverSaleRouter.get("/:id", async (request, response) => {
  response.json({ data: await getDriverSale(parseRecordId(request.params.id)) });
});

driverSaleRouter.post("/", async (request, response) => {
  if (!request.is("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  }
  response.status(201).json({ data: await createDriverSale(parseDriverSaleCreateInput(request.body)) });
});

driverSaleRouter.patch("/:id", async (request, response) => {
  if (!request.is("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  }
  response.json({
    data: await editDriverSale(parseRecordId(request.params.id), parseDriverSaleEditInput(request.body)),
  });
});

driverSaleRouter.post("/:id/settle", async (request, response) => {
  if (!request.is("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  }
  response.json({
    data: await settleDriverSale(parseRecordId(request.params.id), parseDriverSaleSettleInput(request.body)),
  });
});

driverSaleRouter.post("/:id/cancel", async (request, response) => {
  if (!request.is("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  }
  response.json({
    data: await cancelDriverSale(parseRecordId(request.params.id), parseDriverSaleCancelInput(request.body)),
  });
});
