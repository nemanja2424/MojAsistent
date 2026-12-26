import assert from "node:assert/strict";
import test from "node:test";
import { addRule, FULL_PROBLEM, isAskedToRemember, NOTHING_PROBLEM, readMemoryReply, removeRule, SECRET_PROBLEM, type MemoryContext } from "../src/lib/memory-rules.ts";
import { MAX_MEMORIES } from "../src/lib/rajka-settings.ts";

const context = (message: string, more: Partial<MemoryContext> = {}): MemoryContext => ({ message, known: [], rejected: [], about: "", rules: "", ...more });
const change = (more: object) => ({
  quote: "", about_user: true, stated_as_fact: true, still_true_in_a_month: true, changes_future_answers: true, sensitive: false,
  action: "add", number: 0, other_number: 0, text: "", ...more,
});
const reply = (changes: object[], rule = "", rule_quote = "") => ({ changes: changes.map(change), rule, rule_quote });
const memory = (id: string, content: string) => ({ id, content });

test("trajna činjenica se pamti, a prolazna i osetljiva ne", () => {
  const message = "Treniram utorkom, a danas me boli koleno.";
  const fact = { quote: "treniram utorkom", text: "Treniraš utorkom." };
  assert.deepEqual(readMemoryReply(reply([fact]), context(message)), [{ kind: "add", text: "Treniraš utorkom." }]);
  assert.deepEqual(readMemoryReply(reply([{ quote: "boli koleno", text: "Boli te koleno.", still_true_in_a_month: false }]), context(message)), []);
  assert.deepEqual(readMemoryReply(reply([{ quote: "boli koleno", text: "Boli te koleno.", sensitive: true }]), context(message)), []);
});

test("ono čega nema u poruci se ne pamti", () => {
  assert.deepEqual(readMemoryReply(reply([{ quote: "živim u Nišu", text: "Živiš u Nišu." }]), context("Koliko ima do Niša?")), []);
});

test("na „zapamti“ se pamti i osetljivo, ali ne i lozinka", () => {
  const asked = "Zapamti da sam alergičan na kikiriki.";
  assert.equal(readMemoryReply(reply([{ quote: "alergičan na kikiriki", text: "Imaš alergiju na kikiriki.", sensitive: true }]), context(asked))[0].kind, "add");
  const secret = "Zapamti da mi je lozinka zeka123.";
  assert.deepEqual(readMemoryReply(reply([{ quote: "lozinka zeka123", text: "Lozinka ti je zeka123." }]), context(secret)), [{ kind: "problem", text: SECRET_PROBLEM }]);
  assert.deepEqual(readMemoryReply(reply([]), context("Zapamti ovo, molim te.")), [{ kind: "problem", text: NOTHING_PROBLEM }]);
});

test("poznato i odbijeno se ne upisuje ponovo", () => {
  const message = "Radim od kuće.";
  const changes = reply([{ quote: "radim od kuće", text: "Radiš od kuće." }]);
  assert.deepEqual(readMemoryReply(changes, context(message, { known: [memory("5", "radiš od kuće")] })), []);
  assert.deepEqual(readMemoryReply(changes, context(message, { rejected: ["Radiš od kuće."] })), []);
  assert.equal(readMemoryReply(changes, context(`Zapamti: ${message}`, { rejected: ["Radiš od kuće."] }))[0].kind, "add");
});

test("nova vrednost menja staru stavku", () => {
  const known = [memory("5", "Živiš u Nišu."), memory("9", "Imaš psa.")];
  const steps = readMemoryReply(reply([{ quote: "preselio u Beograd", action: "update", number: 1, text: "Živiš u Beogradu." }]), context("Preselio sam se. Da, preselio u Beograd.", { known }));
  assert.deepEqual(steps, [{ kind: "update", memory: known[0], text: "Živiš u Beogradu." }]);
});

test("briše samo kad je traženo, a „ne pamti“ ne dozvoljava novo", () => {
  const known = [memory("5", "Imaš psa.")];
  const forget = { action: "forget", number: 1 };
  assert.deepEqual(readMemoryReply(reply([forget]), context("Šetam psa svaki dan.", { known })), []);
  assert.equal(readMemoryReply(reply([forget]), context("Zaboravi da imam psa.", { known }))[0].kind, "forget");
  const steps = readMemoryReply(reply([forget, { quote: "imam psa", text: "Voliš pse." }], "Bez pasa.", "psa"), context("Ne pamti više da imam psa.", { known }));
  assert.deepEqual(steps.map(({ kind }) => kind), ["forget"]);
  assert.equal(isAskedToRemember("Nemoj to da pamtiš, nemoj da zapamtiš."), false);
});

test("pravilo ulazi samo kad je jasno traženo, inače se nudi", () => {
  const rule = "Piši kratko.";
  assert.deepEqual(readMemoryReply(reply([], rule, "piši kratko"), context("Ubuduće piši kratko.")), [{ kind: "rule", text: rule }]);
  assert.deepEqual(readMemoryReply(reply([], rule, "piši kratko"), context("Volim kad je jasno, piši kratko.")), [{ kind: "offer", text: rule }]);
  assert.deepEqual(readMemoryReply(reply([], rule, "piši kratko"), context("Ubuduće piši kratko.", { rules: "Piši kratko." })), []);
});

test("pun spisak prvo spaja, pa dodaje", () => {
  const known = Array.from({ length: MAX_MEMORIES }, (_, index) => memory(String(index + 1), `Stavka broj ${index + 1}.`));
  const message = "Zapamti da imam brata.";
  const add = { quote: "imam brata", text: "Imaš brata." };
  assert.deepEqual(readMemoryReply(reply([add]), context(message, { known })), [{ kind: "problem", text: FULL_PROBLEM }]);
  const steps = readMemoryReply(reply([add, { action: "merge", number: 1, other_number: 2, text: "Stavke 1 i 2." }]), context(message, { known }));
  assert.deepEqual(steps.map(({ kind }) => kind), ["merge", "add"]);
});

test("pravilo se dodaje i sklanja kao jedan red", () => {
  assert.equal(addRule("Prvo.", "Drugo.", 100), "Prvo.\nDrugo.");
  assert.equal(addRule("Prvo.", "Prvo.", 100), "Prvo.");
  assert.equal(addRule("Prvo.", "Drugo.", 8), null);
  assert.equal(removeRule("Prvo.\nDrugo.", "Drugo."), "Prvo.");
});
