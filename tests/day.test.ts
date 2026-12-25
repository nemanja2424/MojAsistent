import assert from "node:assert/strict";
import { test } from "node:test";
import { currentDay, formatDay } from "../src/lib/day.ts";

const day = (iso: string) => currentDay(new Date(iso), "Europe/Belgrade", "05:00:00");

test("posle ponoći još traje prethodni dan", () => {
  assert.equal(day("2026-12-26T01:30:00+01:00"), "2026-12-25");
  assert.equal(day("2026-12-26T00:00:00+01:00"), "2026-12-25");
  assert.equal(day("2026-12-26T04:59:59+01:00"), "2026-12-25");
});

test("novi dan počinje tačno u 05:00", () => {
  assert.equal(day("2026-12-26T05:00:00+01:00"), "2026-12-26");
  assert.equal(day("2026-12-26T23:59:00+01:00"), "2026-12-26");
});

test("radi na prelazu meseca, godine i letnjeg vremena", () => {
  assert.equal(day("2027-01-01T02:00:00+01:00"), "2026-12-31");
  assert.equal(day("2028-03-01T02:00:00+01:00"), "2028-02-29");
  assert.equal(day("2027-03-28T04:30:00+02:00"), "2027-03-27");
  assert.equal(day("2027-03-28T05:00:00+02:00"), "2027-03-28");
  assert.equal(day("2026-10-25T04:30:00+01:00"), "2026-10-24");
});

test("datum je ispisan na srpskom, latinicom", () => {
  assert.equal(formatDay("2026-12-25"), "petak, 25. decembar");
});
