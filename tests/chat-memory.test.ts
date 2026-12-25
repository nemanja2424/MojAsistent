import assert from "node:assert/strict";
import { test } from "node:test";
import { dropOverflow, keepFrom, shorten } from "../src/lib/chat-memory.ts";

const pairs = (...sizes: number[]) =>
  sizes.flatMap((tokens) => [{ role: "user" as const, tokens: 100 }, { role: "assistant" as const, tokens }]);

test("šta ostaje od reči do reči", () => {
  assert.equal(keepFrom(pairs(1000, 1000)), 0);
  assert.equal(keepFrom(pairs(30_000, 9000, 9000)), 2);
  // Poslednja dva pitanja ostaju i kad su velika.
  assert.equal(keepFrom(pairs(30_000, 30_000, 30_000)), 2);
});

test("izostavljanje najstarijih poruka", () => {
  assert.equal(dropOverflow(pairs(1000, 1000)).length, 4);
  const rest = dropOverflow(pairs(100_000, 100_000, 1000));
  assert.equal(rest.length, 4);
  assert.equal(rest[0].role, "user");
});

test("skraćivanje", () => {
  assert.equal(shorten("kratko"), "kratko");
  assert.ok(shorten("a".repeat(5000)).length < 900);
});
