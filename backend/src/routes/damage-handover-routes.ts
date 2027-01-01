import { Router } from "express";
import {
  cancelDamageHandover,
  createDamageHandover,
  getDamageHandover,
  getDamageHandoverByRequest,
  listDamageHandovers,
  listPendingDamage,
} from "../services/damage-handover-service.ts";
import { ApiError } from "../utils/api-error.ts";
import {
  parseDamageHandoverCancelInput,
  parseDamageHandoverCreateInput,
  parseDamageHandoverListOptions,
  parsePendingDamageListOptions,
} from "../utils/damage-handover-validation.ts";
import { parseRecordId, parseRequestKey } from "../validators/master-data.ts";

export const damageHandoverRouter = Router();

damageHandoverRouter.get("/pending", async (request, response) => {
  response.json(await listPendingDamage(parsePendingDamageListOptions(request.query)));
});

damageHandoverRouter.get("/", async (request, response) => {
  response.json(await listDamageHandovers(parseDamageHandoverListOptions(request.query)));
});

damageHandoverRouter.get("/by-request/:key", async (request, response) => {
  response.json({ data: await getDamageHandoverByRequest(parseRequestKey(request.params.key)) });
});

damageHandoverRouter.get("/:id", async (request, response) => {
  response.json({ data: await getDamageHandover(parseRecordId(request.params.id)) });
});

damageHandoverRouter.post("/", async (request, response) => {
  if (!request.is("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  }
  response.status(201).json({ data: await createDamageHandover(parseDamageHandoverCreateInput(request.body)) });
});

damageHandoverRouter.post("/:id/cancel", async (request, response) => {
  if (!request.is("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  }
  response.json({
    data: await cancelDamageHandover(parseRecordId(request.params.id), parseDamageHandoverCancelInput(request.body)),
  });
});
