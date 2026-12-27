import assert from "node:assert/strict";
import { test } from "node:test";
import { findSpokenEnd, numberWords, ordinalWords, readAnswer, timeWords, toCyrillic, toSpoken } from "../src/lib/speech.ts";

test("brojevi u reči", () => {
  assert.equal(numberWords(0), "nula");
  assert.equal(numberWords(2, true), "dve");
  assert.equal(numberWords(21, true), "dvadeset jedna");
  assert.equal(numberWords(115), "sto petnaest");
  assert.equal(numberWords(1000), "hiljadu");
  assert.equal(numberWords(2027), "dve hiljade dvadeset sedam");
  assert.equal(numberWords(21500), "dvadeset jedna hiljada petsto");
  assert.equal(ordinalWords(14), "četrnaesti");
  assert.equal(ordinalWords(25), "dvadeset peti");
  assert.equal(ordinalWords(30), "trideseti");
});

test("vreme", () => {
  assert.equal(timeWords("09:00"), "devet sati");
  assert.equal(timeWords("01:00"), "jedan sat");
  assert.equal(timeWords("22:00"), "dvadeset dva sata");
  assert.equal(timeWords("15:45"), "petnaest i četrdeset pet");
  assert.equal(timeWords("00:30"), "ponoć i trideset");
});

test("naslovi", () => {
  const cases: [string, string][] = [
    ["Zubar u 15h", "zubar u petnaest sati"],
    ["Sastanak 9:30", "sastanak devet i trideset"],
    ["Uplata 12.500 RSD", "uplata dvanaest hiljada petsto dinara"],
    ["Faktura 200€", "faktura dvesta evra"],
    ["Popust 10%", "popust deset posto"],
    ["Ispit 14.2.", "ispit četrnaesti februar"],
    ["Plati PDV", "plati pe de ve"],
    ["Позови Ђорђа и Љиљу", "pozovi đorđa i ljilju"],
    ["Teretana 💪 (noge)", "teretana, noge,"],
    ["2,5 kg", "dva zarez pet kilograma"],
    ["Café Müller", "cafe muller"],
    ["Pozovi 0641", "pozovi nula, šest, četiri, jedan"],
    ["ŠTAMPA ZA KLIJENTA", "štampa za klijenta"],
  ];
  for (const [title, expected] of cases) assert.equal(toSpoken(title), expected);
});

test("ćirilica za Google glas", () => {
  assert.equal(toCyrillic(toSpoken("Pozvati knjigovođu, džem i ljubav u 15h")), "позвати књиговођу, џем и љубав у петнаест сати");
});

test("Rajkin odgovor", () => {
  const read = (text: string) => readAnswer(text).map((part) => part.text);
  assert.deepEqual(read("## Plan\n\n- **Prvo** ovo\n1. Zatim `to`\n\n[Sajt](https://a.rs)"), ["Plan. Prvo ovo. 1: Zatim to. Sajt."]);
  assert.deepEqual(read("| Dan | Šta |\n|---|---|\n| Pon | Trening |"), ["Dan, Šta. Pon, Trening."]);
  assert.deepEqual(read("Evo:\n```js\nconst a = 1;\n```\nTo je sve."), ["Evo: Kod je u poruci. To je sve."]);
  assert.ok(read("Ovo je rečenica koja se ponavlja. ".repeat(40)).every((text) => text.length <= 300));
  assert.ok(read("reč ".repeat(400)).every((text) => text.length <= 300));
  assert.equal(readAnswer("This is what you should do with the rice.")[0].isEnglish, true);
});

test("odgovor koji stiže se čita po celim rečenicama", () => {
  const next = (text: string, from = 0, isDone = false) => text.slice(from, findSpokenEnd(text, from, isDone));
  assert.equal(next("Imaš tri obave"), "");
  assert.equal(next("Imaš tri obaveze."), "", "možda tačka nije kraj rečenice");
  assert.equal(next("Imaš tri obaveze. Prva je"), "Imaš tri obaveze. ");
  assert.equal(next("Imaš tri obaveze. Prva je", 18), "");
  assert.equal(next("Imaš tri obaveze. Prva je", 18, true), "Prva je");
  assert.equal(next("Zubar je 14. januara u podne"), "");
  assert.ok(next("Ovo je rečenica. ".repeat(40)).length <= 300);
});

test("blok koda se čita tek kad je ceo", () => {
  const next = (text: string, from = 0, isDone = false) => text.slice(from, findSpokenEnd(text, from, isDone));
  assert.equal(next("Evo.\n```js\nlet a"), "Evo.\n");
  assert.equal(next("Evo.\n```js\nlet a", 5), "");
  assert.equal(next("Evo.\n```js\nlet a\n```\nTo je to.", 5), "```js\nlet a\n```\n");
  assert.equal(next("Evo.\n```js\nlet a", 5, true), "```js\nlet a");
});
