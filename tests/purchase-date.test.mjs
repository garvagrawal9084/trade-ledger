import assert from "node:assert/strict";
import test from "node:test";
import { businessDateFromPicker, currentBusinessDate, dateForPicker, isBusinessDate } from "../src/features/purchases/business-date.ts";

test("today follows the business time zone even across UTC midnight", () => {
  assert.equal(currentBusinessDate(new Date("2026-12-29T18:29:59Z")), "2026-12-29");
  assert.equal(currentBusinessDate(new Date("2026-12-29T18:30:00Z")), "2026-12-30");
});

test("purchase date validates calendar dates and preserves the selected day", () => {
  assert.equal(isBusinessDate("2028-02-29"), true);
  assert.equal(isBusinessDate("2026-02-29"), false);
  assert.equal(isBusinessDate("2026-1-01"), false);
  assert.equal(isBusinessDate("2026-04-31"), false);
  assert.equal(businessDateFromPicker(dateForPicker("2026-12-30")), "2026-12-30");
});
