import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, requestJson } from "../src/services/api-request.ts";
import {
  confirmCreatedRecord, confirmMasterUpdate, confirmVersionedRecord, hasMatchingAudit, matchesSavedFields,
  newRecordId, recordSaveTimeoutMs, saveConfirmationTimeoutMs, saveWithConfirmation, transactionSaveTimeoutMs,
} from "../src/services/save-confirmation.ts";

const id = "507f1f77bcf86cd799439011";
const input = {
  name: "Bread",
  unit: "piece",
  piecesPerCrate: null,
  defaultPurchasePriceMinor: 2000,
  defaultSalePriceMinor: 2500,
  defaultLess: { type: "percentage", percentage: "2.00", amountMinor: null },
  active: true,
};
const saved = { ...input, id, currency: "INR", createdAt: "2027-01-01T00:00:00.000Z", updatedAt: "2027-01-01T00:00:00.000Z" };
const networkError = () => new ApiError("Network request failed", "NETWORK_ERROR");
const notFound = () => new ApiError("Product not found", "NOT_FOUND", 404);

function createProductWithConfirmation(input, id, submit, lookUp) {
  return saveWithConfirmation({
    submit: async () => confirmCreatedRecord(await submit(), id, input),
    confirm: async () => confirmCreatedRecord(await lookUp(), id, input),
    retrySafe: true,
  });
}

test("a regular product save confirms immediately without a follow-up read", async () => {
  const result = await createProductWithConfirmation(input, id, async () => saved, async () => assert.fail("Unexpected lookup"));
  assert.equal(result, saved);
  assert.match(newRecordId(), /^[0-9a-f]{24}$/);
  assert.notEqual(newRecordId(), newRecordId());
});

test("a stalled response is confirmed by the exact saved record after the short save deadline", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const url = "https://example.com/products";
  const fetch = t.mock.method(globalThis, "fetch", async (path, options) => {
    if (options.method === "POST") {
      assert.equal(JSON.parse(options.body).clientId, id);
      return new Promise(() => {});
    }
    assert.equal(path, `${url}/${id}`);
    return Response.json({ ...saved, defaultLess: { type: "percentage", percentage: "2E+0", amountMinor: null } });
  });
  const result = createProductWithConfirmation(input, id,
    () => requestJson(url, { method: "POST", body: { ...input, clientId: id }, timeoutMs: recordSaveTimeoutMs }),
    () => requestJson(`${url}/${id}`, { timeoutMs: saveConfirmationTimeoutMs }),
  );
  t.mock.timers.tick(recordSaveTimeoutMs);
  assert.equal((await result).id, id);
  assert.equal(fetch.mock.callCount(), 2);
});

test("a lost request is safely retried after the record cannot be found", async () => {
  let submissions = 0;
  let lookups = 0;
  const result = await createProductWithConfirmation(input, id, async () => {
    if (++submissions === 1) throw networkError();
    return saved;
  }, async () => {
    lookups++;
    throw notFound();
  });
  assert.equal(result, saved);
  assert.equal(submissions, 2);
  assert.equal(lookups, 1);
});

test("a duplicate identifier is resolved to the previously saved product", async () => {
  const result = await createProductWithConfirmation(input, id, async () => {
    throw new ApiError("Duplicate value", "CONFLICT", 409);
  }, async () => saved);
  assert.equal(result, saved);
});

test("a previous save with different details cannot confirm an edited draft", async () => {
  await assert.rejects(createProductWithConfirmation({ ...input, defaultSalePriceMinor: 3000 }, id, async () => {
    throw new ApiError("Duplicate value", "CONFLICT", 409);
  }, async () => saved), error => error.code === "SAVE_CONFLICT");
});

test("financial creates replay the same idempotency key when the first response stalls and read-back finds no record", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const resources = ["purchases", "driver-sales", "payments", "damage-handovers"];
  const calls = new Map();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (options.method === "GET") {
      assert.match(url, /\/by-request\/request-/);
      return new Response(null, { status: 404 });
    }
    const resource = url.split("/").at(-1);
    const body = JSON.parse(options.body);
    assert.equal(body.idempotencyKey, `request-${resource}`);
    const attempt = (calls.get(resource) ?? 0) + 1;
    calls.set(resource, attempt);
    if (attempt === 1) return new Promise(() => {});
    return Response.json({ id, resource });
  });

  const saves = resources.map(resource => {
    const body = { idempotencyKey: `request-${resource}` };
    return saveWithConfirmation({
      retrySafe: true, submit: () => requestJson(`https://example.com/${resource}`, {
        method: "POST", body, timeoutMs: transactionSaveTimeoutMs,
      }),
      confirm: () => requestJson(`https://example.com/${resource}/by-request/${body.idempotencyKey}`, { timeoutMs: saveConfirmationTimeoutMs }),
    });
  });
  t.mock.timers.tick(transactionSaveTimeoutMs);
  assert.deepEqual(await Promise.all(saves), resources.map(resource => ({ id, resource })));
  assert.deepEqual([...calls.values()], [2, 2, 2, 2]);
});

test("financial read-back confirms a committed request without replaying the write", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const resources = ["purchases", "driver-sales", "payments", "damage-handovers"];
  const submissions = new Map();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const [, resource] = new URL(url).pathname.split("/");
    if (options.method === "POST") {
      submissions.set(resource, (submissions.get(resource) ?? 0) + 1);
      return new Promise(() => {});
    }
    return Response.json({ id, resource, reference: "confirmed" });
  });
  const saves = resources.map(resource => {
    const base = `https://example.com/${resource}`;
    return saveWithConfirmation({ retrySafe: true,
      submit: () => requestJson(base, { method: "POST", body: { idempotencyKey: `request-${resource}` }, timeoutMs: transactionSaveTimeoutMs }),
      confirm: async () => {
        const saved = await requestJson(`${base}/by-request/request-${resource}`, { timeoutMs: saveConfirmationTimeoutMs });
        return matchesSavedFields(saved, { resource, reference: "confirmed" }) ? saved : null;
      },
    });
  });
  t.mock.timers.tick(transactionSaveTimeoutMs);
  assert.deepEqual((await Promise.all(saves)).map(record => record.id), resources.map(() => id));
  assert.deepEqual([...submissions.values()], [1, 1, 1, 1]);
});

test("lost pricing and directory update responses can be confirmed by the submitted fields", async () => {
  const changes = { active: false, less: { type: "percentage", percentage: "2.00", amountMinor: null } };
  const actual = { id, version: 7, active: false, less: { type: "percentage", percentage: "2E+0", amountMinor: null } };
  let submissions = 0;
  const result = await saveWithConfirmation({ retrySafe: true,
    submit: async () => { submissions++; throw networkError(); },
    confirm: async () => confirmMasterUpdate(actual, id, changes, 6),
  });
  assert.equal(result, actual);
  assert.equal(submissions, 1);
  assert.throws(() => confirmMasterUpdate(actual, id, { active: true }, 6), error => error.code === "SAVE_CONFLICT");
});

test("versioned invoice correction and cancellation confirm the exact revision and audit reason", async () => {
  const expected = { status: "finalized", suppliers: [{ supplierId: "supplier", items: [{ productId: "bread", quantity: "10", damagedQuantity: "2.00" }] }] };
  const actual = { id, version: 3, status: "finalized", suppliers: [{ supplierId: "supplier", items: [{ productId: "bread", quantity: "1E+1", damagedQuantity: "2", price: 100 }] }], auditLogs: [{ action: "corrected", reason: "Price correction", previousVersion: 2 }] };
  assert.ok(matchesSavedFields(actual, expected));
  assert.ok(hasMatchingAudit(actual, "corrected", "Price correction", 2));
  const result = await saveWithConfirmation({ retrySafe: true,
    submit: async () => { throw new ApiError("Version conflict", "CONFLICT", 409); },
    confirm: async () => confirmVersionedRecord(actual, id, 2, matchesSavedFields(actual, expected) && hasMatchingAudit(actual, "corrected", "Price correction", 2)),
  });
  assert.equal(result, actual);
  assert.throws(() => confirmVersionedRecord(actual, id, 2, false), error => error.code === "SAVE_CONFLICT");
  assert.throws(() => confirmVersionedRecord({ ...actual, version: 4 }, id, 2, true), error => error.code === "SAVE_CONFLICT");
  assert.equal(confirmVersionedRecord({ ...actual, version: 2 }, id, 2, false), null);
  const cancelled = { ...actual, status: "cancelled", version: 4, auditLogs: [{ action: "cancelled", reason: "Duplicate", previousVersion: 3 }] };
  assert.equal(confirmVersionedRecord(cancelled, id, 3, hasMatchingAudit(cancelled, "cancelled", "Duplicate", 3)), cancelled);
  assert.equal(hasMatchingAudit(cancelled, "cancelled", "Other reason", 3), false);
});

test("an unguarded update checks the saved record without automatically sending another write", async () => {
  let submissions = 0;
  await assert.rejects(saveWithConfirmation({ retrySafe: false,
    submit: async () => { submissions++; throw networkError(); },
    confirm: async () => null,
  }), error => error.code === "NETWORK_ERROR");
  assert.equal(submissions, 1);
});

test("a financial create respects a definitive idempotency conflict", async () => {
  await assert.rejects(saveWithConfirmation({
    retrySafe: true,
    confirmOnConflict: false,
    submit: async () => { throw new ApiError("Request ID already used", "CONFLICT", 409); },
    confirm: async () => assert.fail("An incompatible original request cannot be confirmed"),
  }), error => error.code === "CONFLICT");
});

test("temporary failures are bounded and validation errors are shown immediately", async () => {
  let submissions = 0;
  let lookups = 0;
  await assert.rejects(createProductWithConfirmation(input, id, async () => {
    submissions++;
    throw networkError();
  }, async () => {
    lookups++;
    throw networkError();
  }), error => error.code === "NETWORK_ERROR");
  assert.equal(submissions, 2);
  assert.equal(lookups, 2);

  await assert.rejects(createProductWithConfirmation(input, id, async () => {
    throw new ApiError("Invalid input", "VALIDATION_ERROR", 400);
  }, async () => assert.fail("Unexpected lookup")), error => error.code === "VALIDATION_ERROR");
});
