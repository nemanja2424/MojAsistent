import assert from "node:assert/strict";
import { test } from "node:test";
import { describeHabits, describeOverview, describeTasks, fitToQuestion, habitPeriod, nameLookup, printCall, readLookup, toFunctions, WITHOUT_AREA, type FoundTask, type Lookup } from "../src/lib/planner-tools.ts";

const TODAY = "2026-12-26"; // subota
const ALL = ["tasks", "overview", "habits"] as const;
const read = (tool: string, input: unknown) => readLookup(tool, input, [...ALL], ["Posao", "Kuća"]);
const lookup = (tool: string, input: unknown): Lookup => {
  const result = read(tool, input);
  assert.ok("lookup" in result, JSON.stringify(result));
  return result.lookup;
};

test("ispravan obrazac se čita, a prazna polja su bez ograničenja", () => {
  const all = lookup("tasks", {});
  assert.deepEqual([all.status, all.date, all.from, all.to, all.area], ["any", "planned", null, null, ""]);
  assert.equal(lookup("tasks", { area: "posao" }).area, "Posao");
  assert.equal(lookup("tasks", { area: WITHOUT_AREA }).area, WITHOUT_AREA);
  const turned = lookup("tasks", { from: "2026-12-27", to: "2026-12-21" });
  assert.deepEqual([turned.from, turned.to], ["2026-12-21", "2026-12-27"]);
  assert.equal(lookup("tasks", { date: "finished", status: "open" }).status, "done");
  assert.equal(lookup("tasks", { date: "undated", from: "2026-12-21" }).from, null);
});

test("pogrešan obrazac vraća grešku, a polje koje alat ne koristi ne smeta", () => {
  for (const wrong of [{ area: "Sport" }, { from: "2026-02-31" }, { to: "sutra" }, { status: "late" }, null]) {
    assert.ok("error" in read("tasks", wrong), JSON.stringify(wrong));
  }
  assert.ok("error" in read("delete", {}));
  assert.ok("error" in readLookup("habits", {}, ["tasks", "overview"], []), "navike nisu za zajednički chat");
  assert.equal(lookup("habits", { area: "Sport", status: "late" }).area, "");
});

test("filter koji korisnik nije tražio se izostavlja", () => {
  const fit = (input: unknown, question: string) => fitToQuestion(lookup("tasks", input), question);
  const guessed = fit({ area: "Kuća", from: TODAY, to: TODAY }, "Koje obaveze imam za danas");
  assert.deepEqual([guessed.lookup.area, guessed.ignored.area, guessed.lookup.from], ["", "Kuća", TODAY]);
  assert.equal(fit({ area: "Kuća" }, "šta imam oko kuće").lookup.area, "Kuća");
  assert.equal(fit({ area: "Posao" }, "Шта ми је остало за посао?").lookup.area, "Posao");
  assert.equal(fit({ area: "Posao" }, "imam li nešto vezano za poslove\na sutra?").lookup.area, "Posao");
  assert.equal(fit({ area: WITHOUT_AREA }, "šta nema oblast").lookup.area, WITHOUT_AREA);
  assert.deepEqual(fit({ text: "obaveze ponud" }, "obaveze oko ponude"), { lookup: lookup("tasks", { text: "ponud" }), ignored: { area: "", text: "obaveze" } });
});

test("poziv se beleži kako ga je model popunio", () => {
  assert.equal(printCall("tasks", { tool: "tasks", text: "", area: "Lično", from: TODAY }), 'tasks(area: "Lično", from: "2026-12-26")');
  assert.equal(printCall("habits", null), "habits()");
});

test("ispod odgovora piše šta je gledano", () => {
  assert.equal(nameLookup(lookup("tasks", { status: "open", from: "2026-12-21", to: "2026-12-27", area: "Posao" }), TODAY), "Obaveze: otvorene, 21–27. decembar, Posao");
  assert.equal(nameLookup(lookup("tasks", { from: TODAY, to: TODAY }), TODAY), "Obaveze: danas");
  assert.equal(nameLookup(lookup("tasks", { text: "ponud" }), TODAY), "Obaveze: „ponud“");
  assert.equal(nameLookup(lookup("overview", { from: "2026-12-01", to: "2026-12-31", group: "area" }), TODAY), "Pregled obaveza: 1. dec – 31. dec, po oblastima");
  assert.equal(nameLookup(lookup("habits", {}), TODAY), "Navike");
});

const task = (change: Partial<FoundTask>): FoundTask => ({
  id: "1", kind: "task", title: "Poslati ponudu", note: "", status: "open", areaId: null, areaName: null, dueDate: null, dueTime: null, endTime: null, remindAt: null,
  isPrivate: true, ownerId: "1", ownerName: "Ana", closedById: null, closedByName: null, series: null, occurrenceDate: null, day: null, finishedOn: null, more: 0, ids: ["1"], ...change,
});

test("spisak kaže šta kasni i da nije ceo", () => {
  const text = describeTasks([task({ day: "2026-12-24", dueTime: "14:00", areaName: "Posao" }), task({ day: TODAY, more: 3 })], 230, "1", TODAY);
  assert.match(text, /^230 tasks found\. Only the first 5 are below/);
  assert.match(text, /planned for 2026-12-24 \(četvrtak\) at 14:00 \| open, LATE \| area Posao/);
  assert.match(text, /repeats: this is the first date, and 3 more of the same task are included/);
  assert.match(describeTasks([task({ more: 9 }), task({})], 11, "1", TODAY), /^11 tasks found\. They are dates of 2 different tasks, all listed below\./);
  assert.match(describeTasks([task({ isPrivate: false, ownerId: "2", ownerName: "Iva" })], 1, "1", TODAY), /^1 task found\.\n.*shared, added by Iva$/);
  assert.equal(describeTasks([], 0, "1", TODAY), "No matching tasks.");
});

test("pregled broji po grupama", () => {
  const row = { finished: 4, open: 2, late: 1, dropped: 0 };
  assert.match(describeOverview([{ name: null, ...row }], "none"), /- Total: 4 finished, 2 open \(1 of them late\), 0 dropped/);
  assert.match(describeOverview([{ name: null, ...row }], "area"), /without an area/);
});

test("navike: propušteni dani, bez današnjeg koji još traje", () => {
  const daily = { id: "1", name: "Čitanje", areaId: null, areaName: null, schedule: "daily" as const, weekdays: null, weeklyTarget: null, startedOn: "2026-12-22", days: ["2026-12-22", "2026-12-24", "2026-12-25"] };
  const text = describeHabits([daily], "2026-12-21", "2026-12-27", TODAY);
  assert.match(text, /done on 3 of 4 planned days \| missed: 2026-12-23 \| not done today yet \| last done 2026-12-25/);
  const weekly = { ...daily, schedule: "weekly_count" as const, weeklyTarget: 2, startedOn: "2026-12-07", days: ["2026-12-08", "2026-12-10", "2026-12-15", "2026-12-24"] };
  assert.match(describeHabits([weekly], "2026-12-07", TODAY, TODAY), /goal reached in 1 of 2 whole weeks/);
  assert.deepEqual(habitPeriod({ from: null, to: null }, TODAY), { from: "2026-11-30", to: TODAY });
});

test("alati za OpenAI su u jednoj grupi i imaju samo svoja polja", () => {
  const { type, tools } = toFunctions(["tasks", "overview"], ["Posao"]);
  assert.equal(type, "namespace");
  assert.deepEqual(tools.map(({ name }) => name), ["tasks", "overview"]);
  assert.deepEqual(Object.keys((tools[1].parameters as { properties: object }).properties), ["from", "to", "area", "group"]);
});
