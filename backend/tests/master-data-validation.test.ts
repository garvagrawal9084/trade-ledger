import assert from "node:assert/strict";
import test from "node:test";
import {
  parseAreaProductInput,
  parseAreaProductListOptions,
  parseDirectoryInput,
  parseListOptions,
  parseMasterUpdate,
  parseProductInput,
  parseRecordId,
  parseSupplierProductInput,
} from "../src/validators/master-data.ts";

const product = {
  name: " Example product ",
  defaultPurchasePriceMinor: 5000,
  defaultSalePriceMinor: 6000,
};

test("product creation validates exact price and explicit discount types", () => {
  const input = parseProductInput({
    ...product,
    defaultLess: { type: "percentage", percentage: "10.125" },
  }, "create");
  assert.equal(input.name, "Example product");
  assert.equal(input.defaultLess?.percentage?.toString(), "10.125");

  for (const invalid of [
    { ...product, defaultPurchasePriceMinor: "5000" },
    { ...product, defaultSalePriceMinor: -1 },
    { ...product, defaultLess: { type: "percentage", percentage: 10 } },
    { ...product, defaultLess: { type: "percentage", percentage: "100.01" } },
    { ...product, defaultLess: { type: "fixedLine", percentage: "10" } },
    { ...product, currency: "USD" },
    { ...product, unit: "crate" },
    { ...product, unit: "piece", piecesPerCrate: 12 },
    { ...product, unit: "crate", piecesPerCrate: 0 },
    { ...product, unit: "crate", piecesPerCrate: 12.5 },
  ]) {
    assert.throws(() => parseProductInput(invalid, "create"), { name: "ApiError" });
  }

  assert.deepEqual(parseProductInput({ ...product, unit: "Crate", piecesPerCrate: 12 }, "create"), {
    name: "Example product",
    unit: "crate",
    piecesPerCrate: 12,
    defaultPurchasePriceMinor: 5000,
    defaultSalePriceMinor: 6000,
  });
});

test("partial edits distinguish omitted and cleared optional values", () => {
  assert.deepEqual(parseProductInput({ active: false }, "update"), { active: false });
  assert.deepEqual(parseProductInput({ unit: null, piecesPerCrate: null, defaultLess: null }, "update"), {
    unit: null,
    piecesPerCrate: null,
    defaultLess: null,
  });
  assert.deepEqual(parseProductInput({ piecesPerCrate: 10 }, "update"), { piecesPerCrate: 10 });
  assert.deepEqual(parseDirectoryInput({ name: " Example " }, "create"), { name: "Example" });
  assert.throws(() => parseDirectoryInput({}, "update"), { name: "ApiError" });
  assert.throws(() => parseDirectoryInput({ active: "false" }, "update"), { name: "ApiError" });
  assert.throws(() => parseDirectoryInput({ _id: "new" }, "update"), { name: "ApiError" });
});

test("a product creation can reserve its MongoDB identifier for confirmation", () => {
  const clientId = "507f1f77bcf86cd799439011";
  assert.equal(parseProductInput({ ...product, clientId }, "create")._id, clientId);
  assert.throws(() => parseProductInput({ ...product, clientId: "invalid" }, "create"), { name: "ApiError" });
  assert.throws(() => parseProductInput({ clientId }, "update"), { name: "ApiError" });
  assert.throws(() => parseProductInput({ ...product, _id: clientId }, "create"), { name: "ApiError" });
});

test("directory and pricing creates accept client identifiers and version guards are validated", () => {
  const clientId = "507f1f77bcf86cd799439011";
  const productId = "507f1f77bcf86cd799439012";
  const input = { clientId, productId, active: true };
  assert.equal(parseDirectoryInput({ clientId, name: "Supplier" }, "create")._id, clientId);
  assert.equal(parseSupplierProductInput({ ...input, supplierId: clientId, purchasePriceMinor: 1000, less: { type: "none" } }, "create")._id, clientId);
  assert.equal(parseAreaProductInput({ ...input, areaId: clientId, salePriceMinor: 1200 }, "create")._id, clientId);
  assert.throws(() => parseDirectoryInput({ clientId, name: "Supplier" }, "update"), { name: "ApiError" });
  assert.throws(() => parseSupplierProductInput({ clientId, active: false }, "update"), { name: "ApiError" });
  assert.deepEqual(parseMasterUpdate({ active: false, expectedVersion: 4 }), { fields: { active: false }, expectedVersion: 4 });
  for (const expectedVersion of [-1, 0.5, "2", null]) {
    assert.throws(() => parseMasterUpdate({ active: false, expectedVersion }), { name: "ApiError" });
  }
});

test("list query and record identifiers reject malformed values", () => {
  assert.deepEqual(parseListOptions({}), { search: "", status: "all", page: 1, limit: 20 });
  assert.deepEqual(parseListOptions({ search: " [test] ", status: "active", page: "2", limit: "5" }), {
    search: "[test]", status: "active", page: 2, limit: 5,
  });
  for (const invalid of [{ page: "0" }, { limit: "101" }, { status: "unknown" }, { search: ["a", "b"] }]) {
    assert.throws(() => parseListOptions(invalid), { name: "ApiError" });
  }
  assert.throws(() => parseRecordId("invalid"), { name: "ApiError" });
  assert.equal(parseRecordId("507f1f77bcf86cd799439011"), "507f1f77bcf86cd799439011");
});

test("area product pricing validation enforces IDs, nonnegative sale price and filters", () => {
  const areaId = "507f1f77bcf86cd799439011";
  const productId = "507f1f77bcf86cd799439012";
  assert.deepEqual(
    parseAreaProductInput({ areaId, productId, salePriceMinor: 2200, active: true }, "create"),
    { areaId, productId, salePriceMinor: 2200, active: true },
  );
  assert.deepEqual(parseAreaProductInput({ salePriceMinor: 2400 }, "update"), { salePriceMinor: 2400 });
  for (const invalid of [
    { areaId, productId, salePriceMinor: -1 },
    { areaId, productId, salePriceMinor: 22.5 },
    { areaId: "bad", productId, salePriceMinor: 2200 },
    { areaId, productId, salePriceMinor: 2200, extra: 1 },
  ]) {
    assert.throws(() => parseAreaProductInput(invalid, "create"), { name: "ApiError" });
  }
  assert.throws(() => parseAreaProductInput({ areaId }, "update"), { name: "ApiError" });
  assert.deepEqual(parseAreaProductListOptions({ areaId, status: "active", page: "1", limit: "50" }), {
    search: "", status: "active", page: 1, limit: 50, areaId,
  });
});
