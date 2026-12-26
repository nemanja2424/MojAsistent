import assert from "node:assert/strict";
import { test } from "node:test";
import { columnKeys, readShape } from "../src/lib/agent-prompts.ts";
import {
  activeRows, addNote, addPage, addRow, admitRows, cleanSite, gapsOf, isSameSearch, isSupported, mergeRows, nameKey, newState, rowLimit, SPARE, spareRows, tableSources,
  toLeftOut, toTable, toTask, unfinishedRows, type AgentState,
} from "../src/lib/agent-state.ts";
import { calculate } from "../src/lib/calculate.ts";
import { readHtml } from "../src/lib/html-text.ts";

test("spisak raste sa granicom kredita i traženim brojem", () => {
  assert.equal(rowLimit({ limit: 50, target: 15 }), 40);
  assert.equal(rowLimit({ limit: 250, target: 15 }), 75);
  assert.equal(rowLimit({ limit: 50, target: 60 }), 90);
  assert.equal(rowLimit({ limit: 1000, target: 15 }), 150);
});

const start = (columns = ["Telefon", "Grad"]): AgentState =>
  newState({ goal: "Nađi firme", kind: "list", target: 2, canExceed: true, columns, plan: [], doneWhen: "", wantsTodos: false });

test("ista firma se ne upisuje dvaput, a dopunjava se", () => {
  const state = start();
  const page = addPage(state, { url: "https://imenik.example/1", title: "Imenik" });
  assert.deepEqual(mergeRows(state, [{ name: "Hrast d.o.o.", site: "", values: ["", "Niš"] }], page), { added: 1, filled: 1 });
  assert.deepEqual(mergeRows(state, [{ name: "HRAST DOO", site: "www.hrast.example", values: ["018/555-0101", "Beograd"] }], page), { added: 0, filled: 1 });
  assert.equal(state.rows.length, 1);
  assert.deepEqual(state.rows[0].values, ["018/555-0101", "Niš"]);
  assert.equal(state.rows[0].site, "https://www.hrast.example");
});

test("podatak sa sajta same firme ima prednost", () => {
  const state = start();
  mergeRows(state, [{ name: "Hrast", site: "https://hrast.example", values: ["018/555-0000", ""] }], addPage(state, { url: "https://imenik.example/1", title: "" }));
  mergeRows(state, [{ name: "Hrast", site: "", values: ["018/555-0101", ""] }], addPage(state, { url: "https://hrast.example/kontakt", title: "" }));
  assert.equal(state.rows[0].values[0], "018/555-0101");
});

test("telefon i mejl moraju da pišu na strani", () => {
  assert.equal(isSupported("Tel. +381 18 555 0101", "Zovite 018/555-01-01"), true);
  assert.equal(isSupported("018/555-0102", "Zovite 018/555-01-01"), false);
  assert.equal(isSupported("info@hrast.example", "Pišite na INFO@hrast.example"), true);
  assert.equal(isSupported("prodaja@hrast.example", "Pišite na info@hrast.example"), false);
  assert.equal(isSupported("nameštaj po meri, od 1998.", "bilo šta"), true);
});

test("društvena mreža nije sajt firme", () => {
  assert.equal(cleanSite("https://www.facebook.com/hrast"), "");
  assert.equal(cleanSite("hrast.example"), "https://hrast.example");
  assert.equal(cleanSite("nema sajt"), "");
});

test("skoro iste pretrage su iste", () => {
  assert.equal(isSameSearch("Hrast Niš kontakt telefon", "kontakti Hrast telefon nis"), true);
  assert.equal(isSameSearch("proizvođač nameštaja Niš", "proizvođač nameštaja Čačak pčelar med"), false);
});

test("u stavku se ulazi dok nešto fali, a jednom i kad ima samo sajt", () => {
  const state = start();
  Object.assign(addRow(state, "Prva firma")!, { values: ["1", "2"] });
  Object.assign(addRow(state, "Druga firma")!, { values: ["1", "2"], site: "https://druga.example" });
  Object.assign(addRow(state, "Treća firma")!, { tries: 1 });
  Object.assign(addRow(state, "Četvrta firma")!, { tries: 2 });
  assert.deepEqual(unfinishedRows(state).map(({ name }) => name), ["Druga firma", "Treća firma"]);
  assert.deepEqual(gapsOf(state, state.rows[2]), ["Telefon", "Grad"]);
});

test("tabela sadrži samo izabrane redove, sa izvorom i bez pokvarenih kolona", () => {
  const state = start();
  mergeRows(state, [{ name: "Hrast | Sin", site: "", values: ["018/555-0101", ""] }, { name: "Izbačena", site: "", values: ["", ""] }], addPage(state, { url: "https://imenik.example/a(1)", title: "Imenik" }));
  state.rows[1].isDropped = true;
  assert.equal(activeRows(state).length, 1);
  assert.equal(
    toTable(state),
    "| # | Naziv | Telefon | Grad | Izvor |\n| --- | --- | --- | --- | --- |\n| 1 | Hrast / Sin | 018/555-0101 | nije nađeno | [imenik.example](https://imenik.example/a%281%29) |",
  );
  assert.deepEqual(tableSources(state), [{ url: "https://imenik.example/a(1)", title: "Imenik" }]);
});

test("preko cilja se ide dokle ima kredita, redom, a ostale čekaju", () => {
  const state = start();
  for (const name of ["Prva", "Druga", "Treća", "Četvrta", "Peta"]) addRow(state, name);
  const names = () => activeRows(state).map(({ name }) => name);
  admitRows(state, 3);
  assert.deepEqual(names(), ["Prva", "Druga", "Treća"]);
  // Prva i druga su obrađene, a treća je otpala.
  for (const row of state.rows.slice(0, 3)) row.tries = 1;
  Object.assign(state.rows[2], { isDropped: true, reason: "zatvorena" });
  admitRows(state, 0);
  assert.deepEqual(names(), ["Prva", "Druga"]);
  assert.equal(toLeftOut(state), "**Još kandidata, u njih nisam ulazila (2):** Četvrta, Peta.\n\n**Izbacila sam (1):** Treća (zatvorena).");
  admitRows(state, 1);
  assert.deepEqual(names(), ["Prva", "Druga", "Četvrta"]);
  assert.deepEqual(spareRows(state).map(({ reason }) => reason), [SPARE]);
});

test("cilj se popunjava i bez kredita, a ono što je korisnik skinuo se ne vraća", () => {
  const state = start();
  for (const name of ["Prva", "Druga", "Treća"]) addRow(state, name);
  Object.assign(state.rows[0], { isDropped: true, reason: "" });
  admitRows(state, 0);
  assert.deepEqual(activeRows(state).map(({ name }) => name), ["Druga", "Treća"]);
});

test("u chat ne idu beleške i strane, a stanje ostaje celo", () => {
  const state = start();
  assert.equal(addNote(state, "Činjenica.", null), true);
  assert.equal(addNote(state, "činjenica", null), false);
  assert.equal("notes" in toTask("1", "2", "plan", state).state, false);
  assert.equal(state.notes.length, 1);
});

test("svaka kolona je posebno polje, i kad se imena poklapaju", () => {
  assert.deepEqual(columnKeys(["Ima web shop?", "Đubrivo", "Name", "ima web-shop", "???"]), ["ima_web_shop", "djubrivo", "name_3", "ima_web_shop_4", "column_5"]);
  assert.equal("rows" in readShape(start()).shape, true);
  assert.equal("rows" in readShape({ ...start([]), kind: "report" }).shape, false);
});

test("imena se porede bez pravnog oblika i pisma", () => {
  assert.equal(nameKey("Хераст д.о.о. Ниш"), nameKey("Herast DOO Niš"));
});

test("račun", () => {
  assert.equal(calculate("(1200+350)*1,2"), 1860);
  assert.equal(calculate("200 * 15%"), 30);
  assert.equal(calculate("-2 - -3"), 1);
  assert.equal(calculate("10/0"), null);
  assert.equal(calculate("2+"), null);
  assert.equal(calculate("process.exit()"), null);
});

test("iz HTML-a ostaju tekst, kontakt, linkovi i znaci, a ne kod", () => {
  const page = readHtml(
    `<html><head><title>Hrast &amp; sin</title><script>var tajna = 1;</script></head><body><h1>Name&scaron;taj</h1>
     <a href="/kontakt#mapa">Kontakt</a> <a href="mailto:info@hrast.example?subject=x">Pišite</a> <a href="https://drugi.example/a">Partner</a>
     <a class="add_to_cart" href="/korpa">Dodaj u korpu</a><p>&copy; 2012-2016 Hrast</p></body></html>`,
    "http://hrast.example/",
  );
  assert.equal(page.title, "Hrast & sin");
  assert.match(page.text, /# Nameštaj/);
  assert.match(page.text, /Pišite info@hrast\.example/);
  assert.match(page.text, /Partner \(https:\/\/drugi\.example\/a\)/);
  assert.doesNotMatch(page.text, /tajna/);
  assert.deepEqual(page.links, [{ url: "http://hrast.example/kontakt", text: "Kontakt" }, { url: "http://hrast.example/korpa", text: "Dodaj u korpu" }]);
  assert.deepEqual(page.signs, ["has a shopping cart", "not adapted for phones", "no https", "copyright year 2016"]);
});
