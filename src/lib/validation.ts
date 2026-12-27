import { isValidDay } from "./day.ts";
import { resolveReminder, type ReminderChoice } from "./reminder.ts";
import type { RepeatRule } from "./repeat";
import type { HabitInput, ItemInput, ReminderInput } from "./types";

// Akcije primaju podatke iz pregledača, pa se sve proverava ponovo, bez oslanjanja na TypeScript tipove.

export const MAX_TITLE = 300;
export const MAX_NAME = 80;
/** Ime naloga. */
export const MAX_ACCOUNT_NAME = 40;
export const MAX_NOTE = 5000;
export const MAX_SEARCH = 100;
/** Poruka za Rajku. */
export const MAX_MESSAGE = 8000;
/** Najviše obaveza u jednom planu nedelje. */
export const MAX_BATCH = 100;

export const isId = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,17}$/.test(value);
export const isDay = (value: unknown): value is string =>
  typeof value === "string" && isValidDay(value) && value >= "2000-01-01" && value <= "2100-12-31";
export const isTime = (value: unknown): value is string =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

type Checked<T> = { value: T; error?: undefined } | { value?: undefined; error: string };

const asRecord = (input: unknown) => (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;

export function checkName(input: unknown, max = MAX_NAME): Checked<string> {
  const value = typeof input === "string" ? input.trim() : "";
  if (!value) return { error: "Upiši naziv." };
  if (value.length > max) return { error: `Naziv može imati najviše ${max} znakova.` };
  return { value };
}

/** Vraća popunjen i dan i vreme, i kad prate obavezu. */
function checkItemReminder(input: unknown, due: Pick<ItemInput, "dueDate" | "dueTime">): Checked<ReminderChoice | null> {
  if (input === null || input === undefined) return { value: null };
  const { day, time } = asRecord(input);
  if ((day !== null && !isDay(day)) || (time !== null && !isTime(time))) return { error: "Vreme podsetnika nije ispravno." };
  const reminder = resolveReminder({ day, time }, due);
  if (!reminder.time) return { error: "Izaberi u koliko sati da te podseti, ili isključi podsetnik." };
  if (!reminder.day) return { error: "Izaberi datum podsetnika, ili ga isključi." };
  return { value: reminder };
}

export function checkItem(input: unknown): Checked<ItemInput> {
  const { kind, title, note, areaId, dueDate, dueTime, endTime, isPrivate, reminder: chosen } = asRecord(input);
  const name = checkName(title, MAX_TITLE);
  if (name.error !== undefined) return name;
  if (kind !== "task" && kind !== "decision") return { error: "Nepoznata vrsta stavke." };
  if (typeof note !== "string" || note.length > MAX_NOTE) {
    return { error: `Beleška može imati najviše ${MAX_NOTE} znakova.` };
  }
  // Nejasan zahtev ne sme da postane zajednička stavka.
  if (typeof isPrivate !== "boolean") return { error: "Izaberi da li je stavka privatna." };
  if (areaId !== null && !isId(areaId)) return { error: "Oblast nije ispravna." };
  if (dueDate !== null && !isDay(dueDate)) return { error: "Datum nije ispravan." };
  if (dueTime !== null && !isTime(dueTime)) return { error: "Vreme nije ispravno." };
  if (endTime !== null && !isTime(endTime)) return { error: "Vreme kraja nije ispravno." };
  if (dueTime !== null && dueDate === null) return { error: "Uz vreme izaberi i datum." };
  if (endTime !== null && dueTime === null) return { error: "Uz kraj izaberi i početak." };
  const reminder = checkItemReminder(chosen, { dueDate, dueTime });
  if (reminder.error !== undefined) return reminder;
  return { value: { kind, title: name.value, note: note.trim(), areaId, dueDate, dueTime, endTime, isPrivate, reminder: reminder.value } };
}

const isWeekNumber = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 7;

export function checkRepeat(input: unknown): Checked<RepeatRule> {
  const { freq, weekdays, monthDay, endsOn } = asRecord(input);
  if (endsOn !== null && !isDay(endsOn)) return { error: "Kraj ponavljanja nije ispravan." };
  if (freq === "weekly") {
    if (!Array.isArray(weekdays) || weekdays.length === 0) return { error: "Izaberi bar jedan dan za ponavljanje." };
    if (!weekdays.every(isWeekNumber)) return { error: "Dani ponavljanja nisu ispravni." };
    return { value: { freq, weekdays: [...new Set(weekdays)].sort(), monthDay: null, endsOn } };
  }
  if (freq === "monthly" && Number.isInteger(monthDay) && Number(monthDay) >= 1 && Number(monthDay) <= 31) {
    return { value: { freq, weekdays: null, monthDay: Number(monthDay), endsOn } };
  }
  return { error: "Ponavljanje nije ispravno." };
}

export function checkReminder(input: unknown): Checked<ReminderInput & { day: string; time: string }> {
  const { title, note, day, time, repeat, isPrivate } = asRecord(input);
  const name = checkName(title, MAX_TITLE);
  if (name.error !== undefined) return name;
  if (typeof note !== "string" || note.length > MAX_NOTE) return { error: `Tekst može imati najviše ${MAX_NOTE} znakova.` };
  if (typeof isPrivate !== "boolean") return { error: "Izaberi da li je podsetnik privatan." };
  if (!isDay(day)) return { error: "Izaberi datum." };
  if (!isTime(time)) return { error: "Izaberi u koliko sati da te podseti." };
  if (repeat === null) return { value: { title: name.value, note: note.trim(), day, time, repeat, isPrivate } };
  const rule = checkRepeat(repeat);
  if (rule.error !== undefined) return rule;
  return { value: { title: name.value, note: note.trim(), day, time, repeat: rule.value, isPrivate } };
}

export function checkHabit(input: unknown): Checked<HabitInput> {
  const { name: rawName, areaId, schedule, weekdays, weeklyTarget } = asRecord(input);
  const name = checkName(rawName);
  if (name.error !== undefined) return name;
  if (areaId !== null && !isId(areaId)) return { error: "Oblast nije ispravna." };
  const base = { name: name.value, areaId, weekdays: null, weeklyTarget: null };

  if (schedule === "daily") return { value: { ...base, schedule } };
  if (schedule === "weekdays") {
    if (!Array.isArray(weekdays) || weekdays.length === 0) return { error: "Izaberi bar jedan dan." };
    if (!weekdays.every(isWeekNumber)) return { error: "Dani nisu ispravni." };
    return { value: { ...base, schedule, weekdays: [...new Set(weekdays)].sort() } };
  }
  if (schedule === "weekly_count") {
    if (!isWeekNumber(weeklyTarget)) return { error: "Izaberi koliko puta nedeljno." };
    return { value: { ...base, schedule, weeklyTarget } };
  }
  return { error: "Izaberi koliko često." };
}
