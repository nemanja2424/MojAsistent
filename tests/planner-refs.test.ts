import assert from "node:assert/strict";
import { test } from "node:test";
import { groupRefs, splitByRefs, type ShownRef } from "../src/lib/planner-refs.ts";

const ref = (id: string, name: string, kind: ShownRef["kind"] = "task"): ShownRef => ({ kind, id, name, title: name, day: null, status: "open" });
/** Nađeni nazivi kao [tekst, id-jevi]. */
const find = (text: string, refs: ShownRef[], isName = false) => {
  const pieces = splitByRefs(text, groupRefs(refs), isName);
  assert.equal(pieces.map((piece) => piece.text).join(""), text, "tekst mora da ostane isti");
  return pieces.flatMap(({ text: part, groups }) => (groups.length > 0 ? [[part, groups.flatMap(({ refs: named }) => named.map(({ id }) => id)).sort().join()]] : []));
};

test("naziv se prepoznaje bez obzira na velika slova, kvačice i pismo", () => {
  assert.deepEqual(find("Danas: poslati ponudu, pa Čitanje.", [ref("1", "Poslati ponudu"), ref("2", "Citanje", "habit")]), [["poslati ponudu", "1"], ["Čitanje", "2"]]);
  assert.deepEqual(find("Ostaje ti Ljubičasta ponuda", [ref("1", "Љубичаста понуда")]), [["Ljubičasta ponuda", "1"]]);
  assert.deepEqual(find("Poslati\nponudu", [ref("1", "Poslati  ponudu")]), [["Poslati\nponudu", "1"]]);
});

test("samo cela reč, duži naziv ima prednost, a isti se označava jednom", () => {
  assert.deepEqual(find("Zubarska ordinacija", [ref("1", "Zubar")]), []);
  assert.deepEqual(find("Ponuda za Marka, pa Ponuda", [ref("1", "Ponuda"), ref("2", "Ponuda za Marka")]), [["Ponuda za Marka", "2"], ["Ponuda", "1"]]);
  assert.deepEqual(find("Zubar i opet zubar", [ref("1", "Zubar")]), [["Zubar", "1"]]);
  assert.deepEqual(find("Do 5 sati", [ref("1", "5")]), []);
});

test("isti naziv nudi izbor, a ista stavka se ne ponavlja", () => {
  assert.deepEqual(find("Zubar", [ref("1", "Zubar"), ref("2", "zubar"), ref("1", "Zubar")]), [["Zubar", "1,2"]]);
});

test("prepoznaje i skraćen naziv i ispravljenu slovnu grešku", () => {
  const refs = [ref("1", "MojAsistent"), ref("2", "Gneracija materijala iz planova Digitalni marketing"), ref("3", "Qure"), ref("4", "Zubar proba")];
  const short = "Generisanje materijala iz planova";
  assert.deepEqual(find(short, refs, true), [[short, "2"]]);
  assert.deepEqual(find(`${short} — subota 26. decembra, Digitalni marketing, deljena`, refs), [[short, "2"]]);
  assert.deepEqual(find("Zubar", refs, true), [["Zubar", "4"]]);
});

test("nešto drugo ne postaje obaveza", () => {
  const refs = [ref("2", "Gneracija materijala iz planova Digitalni marketing"), ref("4", "Zubar proba"), ref("5", "Obaveze za ispit")];
  for (const text of ["9 obaveza", "Digitalni marketing", "Nema više"]) assert.deepEqual(find(text, refs, true), [], text);
  assert.deepEqual(find("Zubar radi do pet, a materijala ima dovoljno za svaki plan.", refs), []);
});

test("skraćen naziv koji odgovara na više obaveza nudi izbor", () => {
  const refs = [ref("1", "Generisanje materijala iz planova za jesen"), ref("2", "Generisanje materijala iz planova za zimu")];
  assert.deepEqual(find("Generisanje materijala iz planova za j…", refs), [["Generisanje materijala iz planova za j…", "1"]]);
  assert.deepEqual(find("Generisanje materijala…", refs), [["Generisanje materijala…", "1,2"]]);
  assert.deepEqual(find("Generisanje materijala iz planova", refs), [["Generisanje materijala iz planova", "1,2"]]);
});
