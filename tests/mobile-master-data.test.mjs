import assert from "node:assert/strict";
import test from "node:test";
import { formatMoney, moneyInput, parseMoneyMinor, parsePercentage } from "../src/utils/money.ts";
import { resolveApiUrl } from "../src/services/api-url.ts";

test("rupee input converts exactly to safe integer paise", () => {
  assert.equal(parseMoneyMinor("0.29"), 29);
  assert.equal(parseMoneyMinor(".5"), 50);
  assert.equal(parseMoneyMinor("50"), 5000);
  assert.equal(parseMoneyMinor("90071992547409.91"), Number.MAX_SAFE_INTEGER);
  for (const value of ["", "-1", "1.234", "3e2", "90071992547409.92"]) {
    assert.equal(parseMoneyMinor(value), null);
  }
  assert.equal(moneyInput(29), "0.29");
  assert.equal(moneyInput(Number.MAX_SAFE_INTEGER), "90071992547409.91");
  assert.equal(formatMoney(12345678), "₹1,23,456.78");
});

test("percentage text keeps its original precision and rejects values over 100", () => {
  assert.equal(parsePercentage("10.125"), "10.125");
  assert.equal(parsePercentage(".5"), "0.5");
  assert.equal(parsePercentage("100.000"), "100.000");
  assert.equal(parsePercentage("1e-7"), "1e-7");
  for (const value of ["", "-1", "100.000000000000000001", "NaN", "101", "1e3"]) {
    assert.equal(parsePercentage(value), null);
  }
});

test("API URL configuration supports a local development host and requires HTTPS for releases", () => {
  assert.equal(resolveApiUrl(undefined, true, "192.168.1.4:8081"), "http://192.168.1.4:3000");
  assert.equal(resolveApiUrl(undefined, true, "localhost"), "http://localhost:3000");
  assert.equal(resolveApiUrl("https://example.com/", true, "192.168.1.4:8081"), "https://example.com");
  assert.equal(resolveApiUrl("https://example.com/", false), "https://example.com");
  assert.throws(() => resolveApiUrl("http://example.com", false));
  assert.throws(() => resolveApiUrl(undefined, false));
  assert.throws(() => resolveApiUrl("https://user:password@example.com", true));
});
