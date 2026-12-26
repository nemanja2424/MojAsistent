import assert from "node:assert/strict";
import { test } from "node:test";
import { citePages, describePages, isNone, parseLinks, parseSearches, readPage, titleOf, type Page } from "../src/lib/search-text.ts";
import { crawlCredits, describeSpending, findCreditCap, findWebChoice, mapCredits, pagesWithin, WEB_CREDITS } from "../src/lib/web-modes.ts";

const page = (url: string): Page => ({ url, title: "Naslov", text: "tekst", published: null });
const pages = [page("https://www.nbs.rs/kurs"), page("https://sr.wikipedia.org/wiki/Evro_(valuta)")];

test("upiti se čitaju i kad model doda crtice i brojeve", () => {
  assert.deepEqual(parseSearches("rs | now | kurs evra NBS\n- world | Week | OpenAI news\n3. rs | bilo | Irig", 3), [
    { query: "kurs evra NBS", isLocal: true, time: "now" },
    { query: "OpenAI news", isLocal: false, time: "week" },
    { query: "Irig", isLocal: true, time: "any" },
  ]);
});

test("bez upita nema pretrage, a isti se ne šalje dvaput", () => {
  assert.deepEqual(parseSearches("NONE", 3), []);
  assert.deepEqual(parseSearches("Evro je 117 dinara.", 3), []);
  assert.equal(parseSearches("rs | now | Kurs evra\nrs | now | kurs evra", 3).length, 1);
  assert.equal(parseSearches("rs | any | a\nrs | any | b\nrs | any | c", 2).length, 2);
});

test("oznaka postaje link i kad stigne u delovima", () => {
  const cite = citePages(pages);
  const parts = ["Evro je 117 dinara", " [", "S", "1", "]. Kraj", " [S1, S2]", " [S9]!"].map((text) => cite.add(text));
  parts.push(cite.end());
  assert.equal(
    parts.map(({ text }) => text).join(""),
    "Evro je 117 dinara ([nbs.rs](https://www.nbs.rs/kurs)). Kraj ([nbs.rs](https://www.nbs.rs/kurs), [sr.wikipedia.org](https://sr.wikipedia.org/wiki/Evro_%28valuta%29))!",
  );
  assert.equal(parts.flatMap(({ cited }) => cited).length, 3);
});

test("nizovi brojeva i obične zagrade ostaju kakvi jesu", () => {
  const cite = citePages(pages);
  const text = '{"values": [1, 2]} [x] niz[0] [';
  assert.equal(cite.add(text).text + cite.end().text, text);
});

test("strana je bez adresa, sa tekstom oko nađenog mesta", () => {
  const whole = `${"uvod ".repeat(400)}Srednji kurs evra je [117,2](https://nbs.rs) dinara. ![logo](a.png)`;
  const text = readPage("Srednji kurs evra je 117,2 dinara.", whole);
  assert.ok(text.startsWith("Srednji kurs evra je 117,2 dinara.\n---\n"));
  assert.ok(text.endsWith("Srednji kurs evra je 117,2 dinara."));
  assert.equal(readPage("kratko", ""), "kratko");
});

test("model dobija numerisane strane, ili da ništa nije nađeno", () => {
  assert.match(describePages(pages), /\[S1\] Naslov\nhttps:\/\/www\.nbs\.rs\/kurs\ntekst\n\n\[S2\]/);
  assert.match(describePages([]), /Nothing was found/);
});

test("linkovi se čitaju iz odgovora modela", () => {
  assert.deepEqual(parseLinks("https://nbs.rs/kurs | kursna lista.\n- https://rts.rs/vesti, https://nbs.rs/kurs", 5), ["https://nbs.rs/kurs", "https://rts.rs/vesti"]);
  assert.deepEqual(parseLinks("(https://nbs.rs) https://sr.wikipedia.org/wiki/Evro_(valuta)", 5), ["https://nbs.rs", "https://sr.wikipedia.org/wiki/Evro_(valuta)"]);
  assert.deepEqual(parseLinks("MISSING", 5), []);
  assert.ok(isNone("NONE.") && isNone(" none") && !isNone("None of the shops in Niš"));
});

test("naslov strane je iz teksta, pa iz adrese", () => {
  assert.equal(titleOf("https://nbs.rs/a", "uvod\n# **Kursna** lista"), "Kursna lista");
  assert.equal(titleOf("https://nbs.rs/sr/kursna-lista.html"), "kursna lista");
  assert.equal(titleOf("https://nbs.rs/"), "");
  assert.equal(titleOf("https://nbs.rs/%E0%A4%A"), "");
});

test("izveštaj stoji pre izvora, a strana bez teksta je samo adresa", () => {
  const result = describePages([{ ...pages[0], text: "" }], "Nalaz [1]");
  assert.equal(result, "<search_results>\nResearch report:\nNalaz [1]\n\nSources:\n\n[S1] Naslov\nhttps://www.nbs.rs/kurs\n</search_results>");
  assert.equal(readPage("", "ceo tekst", 3), "ceo");
});

test("nepoznat način je isključen, a cene su po cenovniku", () => {
  assert.equal(findWebChoice(true).id, "off");
  assert.equal(findWebChoice("crawl").id, "crawl");
  assert.deepEqual(WEB_CREDITS, { search: 1, advanced: 2, extract: 1, map: 3, crawl: 4, research: 110, deep: 250 });
});

test("granica smanjuje broj strana, a premala ne pušta nijednu", () => {
  assert.equal(pagesWithin(Infinity, 30, mapCredits), 30);
  assert.equal(pagesWithin(1, 30, mapCredits), 10);
  assert.equal(pagesWithin(3, 10, crawlCredits), 5);
  assert.equal(pagesWithin(2, 10, crawlCredits), 0);
  assert.equal(findCreditCap(10), 10);
  assert.equal(findCreditCap(0), 250);
  assert.equal(findCreditCap("10"), 250);
  assert.equal(describeSpending("advanced", 5), "Troši najviše 4 po pitanju. Pretraga: 2.");
  assert.equal(describeSpending("crawl", 3), "Troši najviše 3 po pitanju, do 5 strana.");
  assert.match(describeSpending("deep", 200), /potrebno je 250/);
});
