import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import app from "../src/app.ts";

test("the exported application responds without startup configuration", async () => {
  delete process.env.MONGODB_URI;
  delete process.env.MONGODB_DB_NAME;

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    const root = await fetch(baseUrl);
    assert.equal(root.status, 200);
    assert.deepEqual(await root.json(), { data: { service: "billing-api", status: "ok" } });

    const unknown = await fetch(`${baseUrl}/unknown`);
    assert.equal(unknown.status, 404);
    assert.equal((await unknown.json()).error.code, "NOT_FOUND");

    for (const path of ["/health", "/products"]) {
      const unavailable = await fetch(`${baseUrl}${path}`);
      assert.equal(unavailable.status, 503);
      assert.equal((await unavailable.json()).error.code, "DATABASE_UNAVAILABLE");
    }
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
