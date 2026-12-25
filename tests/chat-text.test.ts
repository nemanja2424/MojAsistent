import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanTitle, detectLanguage, groupChats } from "../src/lib/chat-text.ts";
import type { Chat } from "../src/lib/types.ts";

test("jezik poruke", () => {
  for (const text of ["kako da skinem kamenac iz bojlera", "Šta je ovo?", "napisi mi email za klijenta", "Како си?"]) {
    assert.equal(detectLanguage(text), "sr", text);
  }
  for (const text of ["How do I cook rice?", "Write a short email to my landlord", "what's the difference between them, please explain"]) {
    assert.equal(detectLanguage(text), "en", text);
  }
  assert.equal(detectLanguage("ok"), null);
  assert.equal(detectLanguage("objasni ovo ```const the = what && how```"), "sr");
});

test("ime chata", () => {
  assert.equal(cleanTitle("„Kamenac u bojleru“."), "Kamenac u bojleru");
  assert.equal(cleanTitle("Naslov: učenje za ispit\nobjašnjenje"), "Učenje za ispit");
  assert.equal(cleanTitle("-"), null);
  assert.equal(cleanTitle(""), null);
  assert.equal(cleanTitle("a".repeat(100))?.length, 60);
});

test("grupe chatova", () => {
  const chat = (id: string, day: string, isPinned = false) => ({ id, day, isPinned }) as Chat;
  const groups = groupChats(
    [chat("1", "2026-01-01", true), chat("2", "2026-12-25"), chat("3", "2026-12-24"), chat("4", "2026-12-18"), chat("5", "2026-10-01")],
    "2026-12-25",
  );
  assert.deepEqual(
    groups.map((group) => [group.title, group.chats.map(({ id }) => id).join()]),
    [["Zakačeno", "1"], ["Danas", "2"], ["Juče", "3"], ["Prethodnih 7 dana", "4"], ["Ranije", "5"]],
  );
});
