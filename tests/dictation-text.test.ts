import assert from "node:assert/strict";
import { test } from "node:test";
import { placeSpoken } from "../src/lib/dictation-text.ts";

test("prazno polje počinje velikim slovom", () => {
  assert.deepEqual(placeSpoken("", "šta me čeka sutra", ""), { text: "Šta me čeka sutra", caret: 17 });
});

test("nastavlja započetu rečenicu uz razmak", () => {
  assert.equal(placeSpoken("Podseti me", "da pozovem Marka", "").text, "Podseti me da pozovem Marka");
  assert.equal(placeSpoken("Podseti me ", " da pozovem ", "").text, "Podseti me da pozovem");
});

test("posle tačke i u novom redu počinje velikim slovom", () => {
  assert.equal(placeSpoken("Gotovo je.", "idemo dalje", "").text, "Gotovo je. Idemo dalje");
  assert.equal(placeSpoken("Prvo\n", "drugo", "").text, "Prvo\nDrugo");
});

test("ubacuje se na mesto kursora", () => {
  assert.deepEqual(placeSpoken("Zovi", "sutra", "Marka"), { text: "Zovi sutra Marka", caret: 10 });
  assert.equal(placeSpoken("Zovi", "Marka", ", pa Jovana").text, "Zovi Marka, pa Jovana");
});

test("bez reči ostaje isto", () => {
  assert.deepEqual(placeSpoken("Zovi", "  ", " Marka"), { text: "Zovi Marka", caret: 4 });
});
