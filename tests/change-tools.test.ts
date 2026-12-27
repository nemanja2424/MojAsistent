import assert from "node:assert/strict";
import { test } from "node:test";
import {
  asksForChange, changeFunctions, countTasksText, describeAdded, describeBulk, describeEdited, editTask, needsConfirm, readChange, type Change, type ChangeContext, type ChangeTool, type TaskRow,
} from "../src/lib/change-tools.ts";

const TODAY = "2026-12-26"; // subota
const END = "05:00";
const context: ChangeContext = {
  today: TODAY, now: "2026-12-26T12:00", dayEndsAt: END, defaultAreaId: null, newItemsPrivate: true, question: "",
  areas: [{ id: "7", name: "Posao", archived: false, isPrivate: false }],
  labels: new Map([
    ["T1", { kind: "task", id: "41", name: "Zubar", ids: ["41"] }], ["T2", { kind: "task", id: "50", name: "Trening", ids: ["50", "51", "52"] }],
    ["H1", { kind: "habit", id: "5", name: "Čitanje", ids: ["5"] }], ["R1", { kind: "reminder", id: "8", name: "Banka", ids: ["8"] }],
  ]),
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
  const row: TaskRow = { kind: "task", is_private: true, title: "Zubar", note: "Knjižica", area_id: 7, due_date: "2026-12-28", due_time: "10:00:00", end_time: "11:30:00", remind_at: null };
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
  assert.equal(tools.length, 13);
  assert.deepEqual(Object.keys((tools.find(({ name }) => name === "check_habit")!.parameters as { properties: object }).properties), ["habit", "status", "day"]);
});

test("potvrdu traže samo trajno brisanje i više obaveza odjednom", () => {
  assert.ok(needsConfirm(change("delete_task", { task: "T1" })));
  assert.ok(needsConfirm(change("change_tasks", { tasks: ["T1", "T2"], action: "finish" })));
  assert.ok(needsConfirm(change("manage_habit", { habit: "H1", habit_action: "delete" })));
  for (const free of [
    change("set_task_status", { task: "T1", status: "dropped" }), change("edit_task", { task: "T2", scope: "following", time: "19:00" }),
    change("stop_repeat", { task: "T2" }), change("add_habit", { title: "Šetnja" }), change("manage_habit", { habit: "H1", habit_action: "archive" }),
  ]) assert.ok(!needsConfirm(free), free.tool);
});

test("više obaveza odjednom, sa ostalim terminima ili bez njih", () => {
  const input = { tasks: ["T1", "T2"], action: "move", day: "2026-12-28" };
  assert.deepEqual(change("change_tasks", input).ids, ["41", "50"]);
  const all = change("change_tasks", { ...input, all_dates: true });
  assert.deepEqual(all.ids, ["41", "50", "51", "52"]);
  assert.equal(describeBulk(all, ["Zubar", "Trening", "Trening"], 1, TODAY), "na pon, 28. dec: Zubar, Trening (bez 1 koje nisu tvoje)");
  for (const wrong of [{ ...input, day: "" }, { ...input, day: "2026-12-20" }, { ...input, tasks: [] }, { ...input, tasks: ["T1", "T9"] }, { ...input, action: "" }, { tasks: ["T1"], action: "area", area: "Posao" }]) {
    fails("change_tasks", wrong);
  }
  assert.deepEqual([1, 3, 5, 12, 21, 22].map(countTasksText), ["1 obaveza", "3 obaveze", "5 obaveza", "12 obaveza", "21 obaveza", "22 obaveze"]);
});

test("ovaj i naredni, ponavljanje i beleška", () => {
  fails("edit_task", { task: "T2", scope: "following", day: "2026-12-29" });
  fails("edit_task", { task: "T1", repeat: "days" });
  assert.deepEqual(change("edit_task", { task: "T1", repeat: "weekly" }).repeat, { kind: "weekly", days: [], monthDay: null, endsOn: null });
  assert.deepEqual(change("edit_task", { task: "T1", note: "remove" }).set, { note: "", replacesNote: true });
  assert.deepEqual(change("edit_task", { task: "T1", visibility: "shared", kind: "decision" }).set, { kind: "decision", isPrivate: false });
});

test("navika: izmena menja samo ono što je popunjeno", () => {
  assert.equal(change("add_habit", { title: "Šetnja" }).habit.schedule, "daily");
  assert.equal(change("add_habit", { title: "Šetnja", schedule: "times_a_week", times: "3" }).habit.weeklyTarget, 3);
  assert.deepEqual(change("edit_habit", { habit: "H1", schedule: "days", weekdays: ["mon", "fri"] }).set, { schedule: "weekdays", weekdays: [1, 5], weeklyTarget: null });
  assert.deepEqual(change("edit_habit", { habit: "H1", title: "Knjiga" }).set, { name: "Knjiga" });
  fails("add_habit", { title: "" });
  fails("add_habit", { title: "A", schedule: "times_a_week" });
  fails("edit_habit", { habit: "H1" });
  fails("manage_habit", { habit: "H1" });
});

test("podsetnik uz obavezu: na njen dan, za drugi dan i bez datuma", () => {
  const add = (input: object) => change("add_task", { title: "Zubar", ...input }).item.reminder;
  assert.deepEqual(add({ day: "2026-12-28", time: "15:00", reminder: "9:00" }), { day: "2026-12-28", time: "09:00" });
  assert.deepEqual(add({ day: "2026-12-28", reminder: "2026-12-27 20:00" }), { day: "2026-12-27", time: "20:00" });
  assert.deepEqual(add({ reminder: "11:00" }), { day: "2026-12-27", time: "11:00" }); // danas je već prošlo
  assert.equal(add({ day: "2026-12-28" }), null);
  for (const reminder of ["sutra", "2026-12-28", "25:00"]) fails("add_task", { title: "Zubar", day: "2026-12-28", reminder });
  fails("add_task", { title: "Zubar", day: TODAY, reminder: "11:00" });
  assert.equal(change("edit_task", { task: "T1", reminder: "remove" }).set.reminder, null);
});

test("podsetnik se pomera zajedno sa obavezom", () => {
  const row: TaskRow = { kind: "task", is_private: true, title: "Zubar", note: "", area_id: null, due_date: "2026-12-28", due_time: "15:00:00", end_time: null, remind_at: "2026-12-27T20:00:00" };
  const next = (set: Parameters<typeof editTask>[1]) => {
    const edited = editTask(row, set, TODAY, END);
    assert.ok("next" in edited);
    return edited.next.remind_at;
  };
  assert.equal(next({ day: "2026-12-30" }), "2026-12-29T20:00");
  assert.equal(next({ time: "16:30" }), "2026-12-27T21:30");
  assert.equal(next({ title: "Zubarka" }), undefined);
  assert.equal(next({ reminder: null }), null);
  assert.equal(next({ day: "2026-12-30", reminder: { day: null, time: "08:00" } }), "2026-12-30T08:00");
  assert.equal(describeEdited(row, { remind_at: null }, "", TODAY, END).details, "bez podsetnika");
});

test("samostalan podsetnik traži vreme, a dan bira sam", () => {
  const add = (input: object) => change("add_reminder", { title: "Banka", ...input });
  assert.equal(add({ time: "18:00" }).at, "2026-12-26T18:00");
  assert.equal(add({ time: "9:00" }).at, "2026-12-27T09:00");
  const weekly = add({ time: "18:00", repeat: "days", weekdays: ["fri"] });
  assert.deepEqual([weekly.at, weekly.reminder.repeat?.weekdays], ["2027-01-01T18:00", [5]]);
  for (const wrong of [{ title: "Banka" }, { title: "", time: "18:00" }, { title: "Banka", time: "11:00", day: TODAY }]) fails("add_reminder", wrong);
  assert.deepEqual(change("edit_reminder", { reminder_label: "R1", time: "10:00" }).set, { time: "10:00" });
  for (const wrong of [{ reminder_label: "R1" }, { reminder_label: "T1", time: "10:00" }, { reminder_label: "R1", skip_next: true, time: "10:00" }]) fails("edit_reminder", wrong);
  assert.ok(!needsConfirm(change("delete_reminder", { reminder_label: "R1" })));
});
