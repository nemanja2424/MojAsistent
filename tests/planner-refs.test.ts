import assert from "node:assert/strict";
import { test } from "node:test";
import { groupRefs, splitByRefs, type ShownRef } from "../src/lib/planner-refs.ts";

const ref = (id: string, name: string, kind: ShownRef["kind"] = "task"): ShownRef => ({ kind, id, name, title: name, day: null, status: "open" });
/** Nađeni nazivi kao [tekst, id-jevi]. */
const find = (text: string, refs: ShownRef[]) => {
  const pieces = splitByRefs(text, groupRefs(refs));
  assert.equal(pieces.map((piece) => piece.text).join(""), text, "tekst mora da ostane isti");
  return pieces.flatMap(({ text: part, group }) => (group ? [[part, group.refs.map(({ id }) => id).join()]] : []));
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

test("skraćen naziv na kartici se prepoznaje samo kad je jedini takav", () => {
  const refs = [ref("1", "Generisanje materijala iz planova za jesen"), ref("2", "Generisanje materijala iz planova za zimu")];
  assert.deepEqual(find("Generisanje materijala iz planova za j…", refs), [["Generisanje materijala iz planova za j…", "1"]]);
  assert.deepEqual(find("Generisanje materijala…", refs), []);
});
