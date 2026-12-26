import assert from "node:assert/strict";
import { test } from "node:test";
import { capAfter, DEFAULT_SETTINGS, describePersonal, MAX_ABOUT, readChanges, readOptions, readSettings, startOptions } from "../src/lib/rajka-settings.ts";

test("prihvata samo poznata i ispravna podešavanja", () => {
  assert.deepEqual(readChanges({ about: "  Živim u Nišu. " }), { about: "Živim u Nišu." });
  assert.deepEqual(readChanges({ isPrivate: false, taskCredits: 30 }), { isPrivate: false, taskCredits: 30 });
  for (const wrong of [null, "tekst", {}, { nesto: 1 }, { toString: "x" }, { isPrivate: "ne" }, { web: "sve" }, { taskCredits: 5 }, { about: "a".repeat(MAX_ABOUT + 1) }]) {
    assert.equal(readChanges(wrong), null, JSON.stringify(wrong));
  }
  assert.equal(readChanges({ showPlan: false, web: "sve" }), null);
});

test("ono što fali ili više ne postoji ima početnu vrednost", () => {
  assert.deepEqual(readSettings(undefined), DEFAULT_SETTINGS);
  assert.deepEqual(readSettings({ web: "ukinuto", visuals: true, staro: 1 }), { ...DEFAULT_SETTINGS, visuals: true });
  assert.deepEqual(readOptions(null), {});
  assert.deepEqual(readOptions({ web: "ukinuto", creditCap: 10, visuals: false, guide: "da" }), { creditCap: 10, visuals: false });
});

test("kad Rajka istražuje ima svoju granicu kredita", () => {
  const settings = { ...DEFAULT_SETTINGS, creditCap: 5, taskCredits: 50 };
  assert.equal(startOptions({ ...settings, web: "search" }).creditCap, 5);
  assert.equal(startOptions({ ...settings, web: "agent" }).creditCap, 50);
  assert.equal(capAfter("agent", { web: "search", creditCap: 5 }, settings), 50);
  assert.equal(capAfter("search", { web: "agent", creditCap: 50 }, settings), 5);
  assert.equal(capAfter("advanced", { web: "search", creditCap: 8 }, settings), 8);
  assert.equal(startOptions({ ...settings, web: "agent", taskCredits: 1000 }).creditCap, 1000);
  assert.equal(readChanges({ creditCap: 1000 }), null);
  assert.deepEqual(readOptions({ web: "agent", creditCap: 1000, visuals: false }), { web: "agent", creditCap: 1000, visuals: false });
  assert.equal(capAfter("research", { web: "search", creditCap: 8 }, settings), 110);
});

test("prazna polja ne dodaju ništa u uputstvo", () => {
  assert.equal(describePersonal({ about: "", rules: "" }), "");
  assert.match(describePersonal({ about: "Živim u Nišu.", rules: "" }), /<about_user>\nŽivim u Nišu\.\n<\/about_user>/);
});
