import { Router } from "express";
import {
  cancelPurchase,
  editPurchase,
  getPurchase,
  getPurchaseByRequest,
  getSupplierCreditBalance,
  listPurchases,
  parsePurchaseCancelInput,
  parsePurchaseEditInput,
  parsePurchaseInput,
  parsePurchaseListOptions,
  savePurchase,
} from "../services/purchase-service.ts";
import { parseRecordId, parseRequestKey } from "../validators/master-data.ts";
import { ApiError } from "../utils/api-error.ts";

export const purchaseRouter = Router();
purchaseRouter.get("/", async (request, response) => {
  response.json(await listPurchases(parsePurchaseListOptions(request.query)));
});
purchaseRouter.get("/credit-balance/:supplierId", async (request, response) => {
  response.json({ data: await getSupplierCreditBalance(parseRecordId(request.params.supplierId)) });
});
purchaseRouter.get("/by-request/:key", async (request, response) => {
  response.json({ data: await getPurchaseByRequest(parseRequestKey(request.params.key)) });
});
purchaseRouter.get("/:id", async (request, response) => {
  response.json({ data: await getPurchase(parseRecordId(request.params.id)) });
});
purchaseRouter.post("/", async (request, response) => {
  if (!request.is("application/json")) throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  response.status(201).json({ data: await savePurchase(parsePurchaseInput(request.body)) });
});
purchaseRouter.patch("/:id", async (request, response) => {
  if (!request.is("application/json")) throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  response.json({ data: await editPurchase(parseRecordId(request.params.id), parsePurchaseEditInput(request.body)) });
});
purchaseRouter.post("/:id/cancel", async (request, response) => {
  if (!request.is("application/json")) throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  response.json({ data: await cancelPurchase(parseRecordId(request.params.id), parsePurchaseCancelInput(request.body)) });
});
