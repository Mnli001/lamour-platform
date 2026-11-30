import test from "node:test";
import assert from "node:assert/strict";
import { isExpired, expiresAt, STORAGE_DAYS } from "../src/lib/site.ts";

test("a museum closes only after the storage period", () => {
  const start = "2026-01-01T00:00:00.000Z";
  const end = Date.parse(start) + STORAGE_DAYS * 86_400_000;
  assert.equal(expiresAt(start).getTime(), end);
  assert.equal(isExpired(start, end - 1), false);
  assert.equal(isExpired(start, end + 1), true);
});
