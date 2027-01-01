import { Router } from "express";
import {
  cancelPayment,
  getOutstandingForSupplier,
  getPayment,
  getPaymentByRequest,
  listPayments,
  savePayment,
} from "../services/payment-service.ts";
import { ApiError } from "../utils/api-error.ts";
import {
  parseCancelPaymentInput,
  parsePaymentInput,
  parsePaymentListOptions,
} from "../utils/payment-validation.ts";
import { parseRecordId, parseRequestKey } from "../validators/master-data.ts";

export const paymentRouter = Router();

paymentRouter.get("/", async (request, response) => {
  const options = parsePaymentListOptions(request.query);
  response.json(await listPayments(options));
});

paymentRouter.get("/outstanding", async (request, response) => {
  const supplierId = parseRecordId(request.query.supplierId);
  response.json({ data: await getOutstandingForSupplier(supplierId) });
});

paymentRouter.get("/by-request/:key", async (request, response) => {
  response.json({ data: await getPaymentByRequest(parseRequestKey(request.params.key)) });
});

paymentRouter.get("/:id", async (request, response) => {
  response.json({ data: await getPayment(parseRecordId(request.params.id)) });
});

paymentRouter.post("/", async (request, response) => {
  if (!request.is("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  }
  response.status(201).json({ data: await savePayment(parsePaymentInput(request.body)) });
});

paymentRouter.post("/:id/cancel", async (request, response) => {
  if (!request.is("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  }
  const { reason } = parseCancelPaymentInput(request.body);
  response.json({ data: await cancelPayment(parseRecordId(request.params.id), reason) });
});
