import { Router } from "express";
import { getPurchase, getSupplierCreditBalance, listPurchases, parsePurchaseInput, savePurchase } from "../services/purchase-service.ts";
import { parseListOptions, parseRecordId } from "../validators/master-data.ts";
import { ApiError } from "../utils/api-error.ts";

export const purchaseRouter = Router();
purchaseRouter.get("/", async (request, response) => {
  const { page, limit } = parseListOptions(request.query);
  response.json(await listPurchases(page, limit));
});
purchaseRouter.get("/credit-balance/:supplierId", async (request, response) => {
  response.json({ data: await getSupplierCreditBalance(parseRecordId(request.params.supplierId)) });
});
purchaseRouter.get("/:id", async (request, response) => {
  response.json({ data: await getPurchase(parseRecordId(request.params.id)) });
});
purchaseRouter.post("/", async (request, response) => {
  if (!request.is("application/json")) throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  response.status(201).json({ data: await savePurchase(parsePurchaseInput(request.body)) });
});
