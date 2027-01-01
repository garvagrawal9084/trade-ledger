import { Router, type Request } from "express";
import { ApiError } from "../utils/api-error.ts";
import { parseListOptions, parseMasterUpdate, parseRecordId, type ListOptions } from "../validators/master-data.ts";

type MasterDataService = {
  list(options: ListOptions): Promise<unknown>;
  get(id: string): Promise<unknown>;
  create(input: Record<string, unknown>): Promise<unknown>;
  update(id: string, input: Record<string, unknown>, expectedVersion?: number): Promise<unknown>;
};

type InputParser = (
  body: unknown,
  mode: "create" | "update",
) => Record<string, unknown>;

function ensureJson(request: Request) {
  if (!request.is("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Use Content-Type: application/json.");
  }
}

export function createMasterDataRouter(service: MasterDataService, parseInput: InputParser, parseQuery = parseListOptions) {
  const router = Router();

  router.get("/", async (request, response) => {
    const options = parseQuery(request.query);
    response.json(await service.list(options));
  });

  router.get("/:id", async (request, response) => {
    const id = parseRecordId(request.params.id);
    response.json({ data: await service.get(id) });
  });

  router.post("/", async (request, response) => {
    ensureJson(request);
    const input = parseInput(request.body, "create");
    const data = await service.create(input);
    response.status(201).json({ data });
  });

  router.patch("/:id", async (request, response) => {
    ensureJson(request);
    const id = parseRecordId(request.params.id);
    const { fields, expectedVersion } = parseMasterUpdate(request.body);
    const input = parseInput(fields, "update");
    response.json({ data: await service.update(id, input, expectedVersion) });
  });

  return router;
}
