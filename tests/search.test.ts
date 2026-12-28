import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { findPlaces, PLACES } from "../src/lib/places.ts";
import { activeFilters, EMPTY_FILTERS, readFilters, readWhere, searchHref } from "../src/lib/search.ts";
import { hasWords, isCloseTo, snippet, splitMatches, wordsOf } from "../src/lib/search-match.ts";

const marked = (text: string, query: string) =>
  splitMatches(text, wordsOf(query)).map(({ text: part, isMatch }) => (isMatch ? `[${part}]` : part)).join("");

test("reči se porede bez kvačica, pisma i velikih slova", () => {
  assert.ok(hasWords("Čišćenje kuće", wordsOf("ciscenje KUCE")));
  assert.ok(hasWords("Чишћење", wordsOf("čišćenje")));
  assert.ok(!hasWords("Zubar", wordsOf("zubar sutra")));
});

test("nađeno se ističe u originalnom tekstu", () => {
  assert.equal(marked("Čišćenje kuće", "ciscenje"), "[Čišćenje] kuće");
  assert.equal(marked("Његова књига", "knjiga"), "Његова [књига]");
  assert.equal(marked("Zubar, pa zubar", "zubar"), "[Zubar], pa [zubar]");
  assert.equal(marked("Trening", "zubar"), "Trening");
});

test("slovna greška i padež nalaze slično, a druga reč ne", () => {
  for (const query of ["zubaru", "zubra", "zubara"]) assert.ok(isCloseTo("Zubar u 15h", wordsOf(query)), query);
  assert.ok(isCloseTo("Kirija", wordsOf("kiriju")));
  assert.ok(!isCloseTo("Zubar", wordsOf("porez")));
  assert.ok(!isCloseTo("Sat", wordsOf("sad")), "kratke reči moraju da se poklope");
});

test("isečak je oko nađene reči i bez Markdown oznaka", () => {
  assert.equal(snippet("**Ponuda** za [Marka](https://a.rs)", ["marka"]), "Ponuda za Marka");
  const long = snippet(`${"uvod ".repeat(60)}zubar ${"kraj ".repeat(60)}`, ["zubar"]);
  assert.ok(long.startsWith("…uvod") && long.includes("zubar") && long.endsWith("…"), long);
});

test("adresa čuva reč, deo i filtere", () => {
  assert.equal(searchHref("zubar"), "/pretraga?q=zubar");
  assert.equal(searchHref("", EMPTY_FILTERS, "navike"), "/pretraga?gde=navike");
  const filters = readFilters({ status: "zavrseno", oblast: "7", datum: "izmisljeno" });
  assert.equal(readWhere("navike", filters), "obaveze", "filteri važe samo za obaveze");
  assert.equal(readWhere("podsetnici", EMPTY_FILTERS), "podsetnici");
  assert.equal(readWhere("izmisljeno", EMPTY_FILTERS), "");
  assert.deepEqual(activeFilters(filters, { areas: [{ id: "7", name: "Posao" }], people: [] }), [
    { name: "status", label: "Završeno" },
    { name: "oblast", label: "Posao" },
  ]);
});

test("strane i opcije se nalaze po nazivu, drugom nazivu i u padežu", () => {
  const first = (query: string, isAdmin = false) => findPlaces(wordsOf(query), isAdmin, true).places[0]?.title;
  assert.equal(first("kraj dana"), "Kraj dana");
  assert.equal(first("lozinku"), "Lozinka");
  assert.equal(first("šifra"), "Lozinka");
  assert.equal(first("navike"), "Navike");
  assert.equal(findPlaces(wordsOf("navike"), false, true).isExact, true);
  assert.equal(findPlaces(wordsOf("šifra"), false, true).isExact, false);
  assert.equal(first("upravljaj nalozima"), undefined);
  assert.equal(first("upravljaj nalozima", true), "Upravljaj nalozima");
  assert.equal(first("zubar"), undefined);
});

test("svaka strana iz pretrage postoji, i svaka opcija ima svoj red", () => {
  const code = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => readFileSync(`src/${name}`, "utf8"))
    .join("\n");
  for (const { href } of PLACES) {
    if (!href) continue;
    const [path, id] = href.split("#");
    assert.ok(existsSync(`src/app/(app)${path}/page.tsx`), path);
    if (id) assert.ok(code.includes(`id="${id}"`), href);
  }
});
