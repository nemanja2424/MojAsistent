import assert from "node:assert/strict";
import { test } from "node:test";
import {
  asksForChange, changeFunctions, describeAdded, describeEdited, editTask, readChange, type Change, type ChangeContext, type ChangeTool, type TaskRow,
} from "../src/lib/change-tools.ts";

const TODAY = "2026-12-26"; // subota
const END = "05:00";
const context: ChangeContext = {
  today: TODAY, dayEndsAt: END, defaultAreaId: null, newItemsPrivate: true, question: "",
  areas: [{ id: "7", name: "Posao", archived: false, isPrivate: false }],
  labels: new Map([["T1", { kind: "task", id: "41", name: "Zubar" }], ["H1", { kind: "habit", id: "5", name: "Čitanje" }]]),
};
const change = <Tool extends ChangeTool>(tool: Tool, input: unknown, other: Partial<ChangeContext> = {}) => {
  const read = readChange(tool, input, { ...context, ...other });
  assert.ok("change" in read, JSON.stringify(read));
  return read.change as Extract<Change, { tool: Tool }>;
};
const fails = (tool: ChangeTool, input: unknown) => assert.ok("error" in readChange(tool, input, context), JSON.stringify(input));

test("izmena je tražena samo kad je traži sama poruka", () => {
  for (const message of ["Dodaj zubara sutra u 15h", "Можеш ли да помериш зубара за петак?", "Da li možeš da dodaš trening?", "Ponuda je gotova", "štikliraj čitanje"]) {
    assert.ok(asksForChange(message, ""), message);
  }
  for (const message of ["Trebalo bi da pomerim zubara", "Šta da uradim danas?", "Kako da dodam obavezu?", "Šta imam sutra?", "", "Baš sam umoran", "Marko i ja putujemo"]) {
    assert.ok(!asksForChange(message, ""), message);
  }
  assert.ok(asksForChange("može", "Da ga dodam u obaveze?"));
  assert.ok(!asksForChange("može", "Važi."));
});

test("nova obaveza: vreme bez dana je danas, a noćni sat ostaje pod istim danom", () => {
  const zubar = change("add_task", { title: " Zubar ", day: "2026-12-27", time: "9:00" }).item;
  assert.deepEqual([zubar.title, zubar.dueDate, zubar.dueTime, zubar.isPrivate, zubar.kind], ["Zubar", "2026-12-27", "09:00", true, "task"]);
  assert.equal(change("add_task", { title: "Zubar", time: "15:00" }).item.dueDate, TODAY);
  assert.equal(change("add_task", { title: "Zubar", day: "", time: "none" }).item.dueDate, null);
  assert.equal(change("add_task", { title: "Voz", day: "2026-12-27", time: "01:30" }).item.dueDate, "2026-12-28");
  assert.equal(change("add_task", { title: "Voz", visibility: "shared" }).item.isPrivate, false);
});

test("oblast važi samo kad je pomenuta", () => {
  const input = { title: "Ponuda", area: "Posao" };
  assert.equal(change("add_task", input).item.areaId, null);
  assert.equal(change("add_task", input, { question: "dodaj ponudu u posao" }).item.areaId, "7");
  assert.equal(change("add_task", { title: "Ponuda" }, { defaultAreaId: "7" }).item.areaId, "7");
});

test("stalna obaveza počinje prvim pravim terminom", () => {
  const training = change("add_task", { title: "Trening", repeat: "days", weekdays: ["tue", "thu"], time: "18:00" });
  assert.deepEqual([training.item.dueDate, training.repeat?.weekdays], ["2026-12-29", [2, 4]]);
  assert.match(describeAdded(training, TODAY, END), /uto, čet, od uto, 29\. dec u 18:00$/);
  assert.equal(change("add_task", { title: "Kirija", repeat: "monthly", day: "2027-01-15" }).repeat?.monthDay, 15);
  fails("add_task", { title: "Trening", repeat: "days", weekdays: [] });
  fails("add_task", { title: "Trening", repeat: "daily", until: "2026-12-20" });
});

test("pogrešan obrazac i nepoznata oznaka vraćaju grešku", () => {
  for (const wrong of [{}, { title: "A", day: "sutra" }, { title: "A", day: "2026-12-25" }, { title: "A", time: "25:00" }, { title: "A", area: "Sport" }, null]) fails("add_task", wrong);
  for (const wrong of [{ task: "T9", day: "2026-12-28" }, { task: "H1", day: "2026-12-28" }, { task: "T1" }, { task: "T1", day: "2026-12-20" }]) fails("edit_task", wrong);
  fails("set_task_status", { task: "T1", status: "done", day: "2026-12-01" });
  fails("check_habit", { habit: "H1", status: "done", day: "2026-12-27" });
  assert.equal(change("edit_task", { task: "[t1]", day: "2026-12-28" }).id, "41");
  assert.deepEqual(change("check_habit", { habit: "H1", status: "done", day: "" }), { tool: "check_habit", id: "5", isDone: true, day: TODAY });
  assert.equal(change("set_task_status", { task: "T1", status: "done", day: TODAY }).day, null);
});

test("pomeranje menja samo ono što je traženo", () => {
  const row: TaskRow = { title: "Zubar", note: "Knjižica", area_id: 7, due_date: "2026-12-28", due_time: "10:00:00", end_time: "11:30:00" };
  const next = (set: Parameters<typeof editTask>[1], from = row) => {
    const edited = editTask(from, set, TODAY, END);
    assert.ok("next" in edited);
    return edited.next;
  };
  assert.deepEqual(next({ day: "2026-12-29" }), { due_date: "2026-12-29", due_time: "10:00", end_time: "11:30" });
  assert.deepEqual(next({ time: "14:00" }), { due_date: "2026-12-28", due_time: "14:00", end_time: "15:30" });
  assert.deepEqual(next({ time: "01:00" }), { due_date: "2026-12-29", due_time: "01:00", end_time: "02:30" });
  assert.deepEqual(next({ day: null }), { due_date: null, due_time: null, end_time: null });
  assert.deepEqual(next({ title: "Zubar", day: "2026-12-28" }), {});
  assert.deepEqual(next({ note: "Poneti snimak", areaId: null }), { area_id: null, note: "Knjižica\nPoneti snimak" });
  assert.equal(next({ time: "09:00" }, { ...row, due_date: null, due_time: null, end_time: null }).due_date, TODAY);

  const moved = describeEdited(row, next({ day: "2026-12-29", time: "09:00" }), "", TODAY, END);
  assert.deepEqual(moved, { kind: "move", details: "pon, 28. dec u 10:00–11:30 → uto, 29. dec u 09:00–10:30" });
  assert.deepEqual(describeEdited(row, { title: "Zubarka" }, "", TODAY, END), { kind: "edit", details: "ranije „Zubar“" });
});

test("svaki alat ima samo svoja polja", () => {
  const tools = changeFunctions(["Posao"]);
  assert.deepEqual(tools.map(({ name }) => name), ["add_task", "edit_task", "set_task_status", "check_habit"]);
  assert.deepEqual(Object.keys((tools[3].parameters as { properties: object }).properties), ["habit", "status", "day"]);
});
