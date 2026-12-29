import assert from "node:assert/strict";
import test from "node:test";
import {
  parseDirectoryInput,
  parseListOptions,
  parseProductInput,
  parseRecordId,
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
  ]) {
    assert.throws(() => parseProductInput(invalid, "create"), { name: "ApiError" });
  }
});

test("partial edits distinguish omitted and cleared optional values", () => {
  assert.deepEqual(parseProductInput({ active: false }, "update"), { active: false });
  assert.deepEqual(parseProductInput({ unit: null, defaultLess: null }, "update"), {
    unit: null,
    defaultLess: null,
  });
  assert.deepEqual(parseDirectoryInput({ name: " Example " }, "create"), { name: "Example" });
  assert.throws(() => parseDirectoryInput({}, "update"), { name: "ApiError" });
  assert.throws(() => parseDirectoryInput({ active: "false" }, "update"), { name: "ApiError" });
  assert.throws(() => parseDirectoryInput({ _id: "new" }, "update"), { name: "ApiError" });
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
