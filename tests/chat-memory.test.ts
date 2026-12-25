import assert from "node:assert/strict";
import { test } from "node:test";
import { dropOverflow, keepFrom, shorten, visibleMedia } from "../src/lib/chat-memory.ts";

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

test("koje slike model vidi", () => {
  const image = (id: string) => ({ id, kind: "image", pages: [] });
  const pdf = (id: string) => ({ id, kind: "pdf", pages: [1, 2, 3].map((number) => ({ number, hasImage: number < 3 })) });
  const turns = [{ files: [image("1")] }, { files: [] }, { files: [pdf("2")] }];
  assert.deepEqual([...visibleMedia(turns, { image: 12, video: 1 })], ["2/1", "2/2", "1/0"]);
  assert.deepEqual([...visibleMedia(turns, { image: 1, video: 1 })], ["2/1"]);
});

test("skraćivanje", () => {
  assert.equal(shorten("kratko"), "kratko");
  assert.ok(shorten("a".repeat(5000)).length < 900);
});
