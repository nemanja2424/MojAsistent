import assert from "node:assert/strict";
import { test } from "node:test";
import { citePages, describePages, parseSearches, readPage, type Page } from "../src/lib/search-text.ts";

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
