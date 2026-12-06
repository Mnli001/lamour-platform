import test from "node:test";
import assert from "node:assert/strict";
import { isExpired, expiresAt, STORAGE_DAYS, closesAt, isClosed, extendedUntil, daysLeft, DELETE_AFTER_CLOSED_DAYS, isDeleted } from "../src/lib/site.ts";

const DAY = 86_400_000;

test("a museum closes only after the storage period", () => {
  const start = "2026-01-01T00:00:00.000Z";
  const end = Date.parse(start) + STORAGE_DAYS * DAY;
  assert.equal(expiresAt(start).getTime(), end);
  assert.equal(isExpired(start, end - 1), false);
  assert.equal(isExpired(start, end + 1), true);
});

test("renewing adds a period to what is left, or starts today once closed", () => {
  const published_at = "2026-01-01T00:00:00.000Z";
  const end = Date.parse(published_at) + STORAGE_DAYS * DAY;
  // renewed 5 days early: the new period starts at the old end, nothing is lost
  const early = extendedUntil({ published_at }, end - 5 * DAY);
  assert.equal(Date.parse(early), end + STORAGE_DAYS * DAY);
  // renewed 10 days after closing: a full period from that day
  const late = end + 10 * DAY;
  assert.equal(Date.parse(extendedUntil({ published_at }, late)), late + STORAGE_DAYS * DAY);
  // paid_until wins over the publish date
  const row = { published_at, paid_until: early };
  assert.equal(closesAt(row).getTime(), Date.parse(early));
  assert.equal(isClosed(row, end + DAY), false);
  assert.equal(daysLeft(row, Date.parse(early) - 1.5 * DAY), 2);
});

test("a closed museum is deleted only after the renewal window; renewing moves the deadline", () => {
  const published_at = "2026-01-01T00:00:00.000Z";
  const close = Date.parse(published_at) + STORAGE_DAYS * DAY;
  const gone = close + DELETE_AFTER_CLOSED_DAYS * DAY;
  assert.equal(isDeleted({ published_at }, gone - 1), false);
  assert.equal(isDeleted({ published_at }, gone + 1), true);
  const renewed = { published_at, paid_until: new Date(close + 3 * DAY + STORAGE_DAYS * DAY).toISOString() };
  assert.equal(isDeleted(renewed, gone + 1), false);
});
