import assert from "node:assert/strict";
import { test } from "node:test";
import { followDue, nextReminder, planReminder, remindAt, shiftReminder, toReminder, toRepeatChoice } from "../src/lib/reminder.ts";
import { toRule, type RepeatRule } from "../src/lib/repeat.ts";

const NOW = "2026-12-27T12:00"; // nedelja
const FRIDAYS: RepeatRule = { freq: "weekly", weekdays: [5], monthDay: null, endsOn: null };

test("prazan dan i vreme prate obavezu", () => {
  const due = { dueDate: "2026-12-28", dueTime: "15:00" };
  assert.equal(remindAt({ day: null, time: null }, due), "2026-12-28T15:00");
  assert.equal(remindAt({ day: "2026-12-27", time: "20:00" }, due), "2026-12-27T20:00");
  assert.equal(remindAt({ day: null, time: null }, { dueDate: "2026-12-28", dueTime: null }), null);
  assert.deepEqual(toReminder("2026-12-28T15:00", due), { day: null, time: null });
  assert.deepEqual(toReminder("2026-12-27T15:00", due), { day: "2026-12-27", time: null });
  assert.equal(toReminder(null, due), null);
});

test("pomeranje obaveze zadržava razmak", () => {
  const from = { dueDate: "2026-12-28", dueTime: "15:00" };
  assert.equal(shiftReminder("2026-12-28T14:30", from, { dueDate: "2026-12-29", dueTime: "09:00" }), "2026-12-29T08:30");
  assert.equal(shiftReminder("2026-12-27T20:00", from, { dueDate: "2027-01-02", dueTime: null }), "2027-01-01T20:00");
  assert.equal(shiftReminder("2026-12-27T20:00", from, { dueDate: null, dueTime: null }), "2026-12-27T20:00");
  // Kad vreme obaveze nestane, podsetnik zadržava ono koje je do tada pratio.
  assert.deepEqual(followDue({ day: null, time: null }, from, { dueDate: "2026-12-28", dueTime: null }), { day: null, time: "15:00" });
  assert.deepEqual(followDue({ day: null, time: null }, from, { dueDate: "2026-12-30", dueTime: "10:00" }), { day: null, time: null });
});

test("sledeći put po pravilu", () => {
  assert.equal(nextReminder(FRIDAYS, "2026-12-27", "18:00", NOW), "2027-01-01T18:00");
  assert.equal(nextReminder(FRIDAYS, "2026-12-27", "18:00", "2027-01-01T18:00"), "2027-01-08T18:00");
  assert.equal(nextReminder(FRIDAYS, "2026-12-01", "18:00", "2027-01-01T17:59"), "2027-01-01T18:00");
  assert.equal(nextReminder({ ...FRIDAYS, endsOn: "2027-01-05" }, "2027-01-02", "18:00", NOW), null);
  assert.equal(nextReminder({ freq: "monthly", weekdays: null, monthDay: 31, endsOn: null }, "2027-02-01", "09:00", NOW), "2027-02-28T09:00");
});

test("jednokratan podsetnik mora da bude u budućnosti", () => {
  assert.deepEqual(planReminder({ day: "2026-12-27", time: "12:01", repeat: null }, NOW), { at: "2026-12-27T12:01" });
  assert.ok("error" in planReminder({ day: "2026-12-27", time: "12:00", repeat: null }, NOW));
  assert.deepEqual(planReminder({ day: "2026-12-27", time: "09:00", repeat: { ...FRIDAYS, weekdays: [7] } }, NOW), { at: "2027-01-03T09:00" });
});

test("sačuvano pravilo se vraća u isti izbor", () => {
  for (const days of [[1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5], [2, 4], [5]]) {
    const rule: RepeatRule = { freq: "weekly", weekdays: days, monthDay: null, endsOn: null };
    assert.deepEqual(toRule(toRepeatChoice(rule), "2027-01-01"), rule);
  }
  assert.deepEqual(toRule(toRepeatChoice({ freq: "monthly", weekdays: null, monthDay: 31, endsOn: null }), "2027-02-28").monthDay, 31);
});
