import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanLinks, listSources, siteName, toSources } from "../src/lib/sources.ts";
import { readAnswer } from "../src/lib/speech.ts";

test("svaki izvor stoji jednom, bez oznake u adresi", () => {
  const sources = toSources([
    { url: "https://www.nbs.rs/kurs?utm_source=openai", title: "Kursna lista" },
    { url: "https://www.nbs.rs/kurs", title: "Kursna lista" },
    { url: "https://rts.rs/vesti?id=5&utm_source=openai" },
  ]);
  assert.deepEqual(sources, [
    { url: "https://www.nbs.rs/kurs", title: "Kursna lista" },
    { url: "https://rts.rs/vesti?id=5", title: "rts.rs" },
  ]);
  assert.equal(siteName(sources[0].url), "nbs.rs");
  assert.equal(listSources(sources), "\n\nIzvori:\n- [Kursna lista](https://www.nbs.rs/kurs)\n- [rts.rs](https://rts.rs/vesti?id=5)");
  assert.equal(listSources([]), "");
});

test("izvor je samo obična veb adresa", () => {
  assert.deepEqual(toSources([{ url: "javascript:alert(1)" }, { url: "oai-weather" }, {}]), []);
});

test("adrese u tekstu su bez oznake", () => {
  assert.equal(cleanLinks("([nbs.rs](https://nbs.rs/?utm_source=openai))"), "([nbs.rs](https://nbs.rs/))");
  assert.equal(cleanLinks("https://a.rs/?utm_source=openai&id=1 https://a.rs/?id=1&utm_source=openai"), "https://a.rs/?id=1 https://a.rs/?id=1");
});

test("oznaka izvora se ne čita naglas", () => {
  const text = readAnswer("Evro je 117 dinara ([nbs.rs](https://nbs.rs/kurs)). Kurs se menja.").map((part) => part.text).join(" ");
  assert.equal(text, "Evro je 117 dinara. Kurs se menja.");
});
