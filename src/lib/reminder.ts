import { addDays, formatDay, formatShortDay, type Day, type Time } from "./day.ts";
import { firstOccurrence, type RepeatChoice, type RepeatRule } from "./repeat.ts";

/** Datum i vreme na satu, "YYYY-MM-DDTHH:MM". Poredi se kao običan tekst. */
export type LocalTime = string;

/** Podsetnik kako se bira uz obavezu. Prazan dan ili vreme prati datum, odnosno vreme obaveze. */
export type ReminderChoice = { day: Day | null; time: Time | null };

/** Kad je obaveza. */
export type Due = { dueDate: Day | null; dueTime: Time | null };

/** Isti oblik iz upita. */
export const LOCAL_TIME_SQL = (column: string) => `to_char(${column}, 'YYYY-MM-DD"T"HH24:MI')`;

export const toLocalTime = ({ date, time }: { date: Day; time: Time }): LocalTime => `${date}T${time}`;
export const dayOf = (at: LocalTime): Day => at.slice(0, 10);
export const timeOf = (at: LocalTime): Time => at.slice(11, 16);

export const resolveReminder = ({ day, time }: ReminderChoice, { dueDate, dueTime }: Due): ReminderChoice => ({ day: day ?? dueDate, time: time ?? dueTime });

/** null i kad nedostaje dan ili vreme. */
export function remindAt(reminder: ReminderChoice | null, due: Due): LocalTime | null {
  if (!reminder) return null;
  const { day, time } = resolveReminder(reminder, due);
  return day && time ? `${day}T${time}` : null;
}

/** Sačuvan podsetnik nazad u izbor: ono što je isto kao kod obaveze, dalje je prati. */
export const toReminder = (at: LocalTime | null, { dueDate, dueTime }: Due): ReminderChoice | null =>
  at === null ? null : { day: dayOf(at) === dueDate ? null : dayOf(at), time: timeOf(at) === dueTime ? null : timeOf(at) };

const toMinutes = (at: LocalTime) => Date.parse(`${at}:00Z`) / 60_000;
const fromMinutes = (minutes: number): LocalTime => new Date(minutes * 60_000).toISOString().slice(0, 16);

export const addMinutes = (at: LocalTime, minutes: number): LocalTime => fromMinutes(toMinutes(at) + minutes);

/** Kad se obaveza pomeri, podsetnik ostaje isto toliko pre nje. Bez datuma, ranijeg ili novog, ostaje gde jeste. */
export function shiftReminder(at: LocalTime, from: Due, to: Due): LocalTime {
  if (!from.dueDate || !to.dueDate) return at;
  const hasTimes = from.dueTime !== null && to.dueTime !== null;
  const minutesOf = ({ dueDate, dueTime }: Due) => toMinutes(`${dueDate}T${hasTimes ? dueTime : "00:00"}`);
  return fromMinutes(toMinutes(at) + minutesOf(to) - minutesOf(from));
}

/** Isto za izbor u obrascu. Ono što prati obavezu, prati je i dalje. */
export function followDue(reminder: ReminderChoice | null, from: Due, to: Due): ReminderChoice | null {
  const at = remindAt(reminder, from);
  return at ? toReminder(shiftReminder(at, from, to), to) : reminder;
}

/** Prvo vreme posle `now` po pravilu, od dana `day` pa nadalje. null kad je ponavljanje završeno. */
export function nextReminder(rule: RepeatRule, day: Day, time: Time, now: LocalTime): LocalTime | null {
  const from = day > dayOf(now) ? day : dayOf(now);
  let next = firstOccurrence(rule, from);
  if (`${next}T${time}` <= now) next = firstOccurrence(rule, addDays(next, 1));
  return rule.endsOn && next > rule.endsOn ? null : `${next}T${time}`;
}

/** Kada prvi put podseća nov ili izmenjen podsetnik. */
export function planReminder({ day, time, repeat }: { day: Day; time: Time; repeat: RepeatRule | null }, now: LocalTime): { at: LocalTime } | { error: string } {
  if (repeat) {
    const at = nextReminder(repeat, day, time, now);
    return at ? { at } : { error: "Ponavljanje se završava pre prvog podsetnika." };
  }
  const at = `${day}T${time}`;
  return at > now ? { at } : { error: "To vreme je već prošlo. Izaberi ono koje tek dolazi." };
}

const ALL_DAYS = "1,2,3,4,5,6,7";
const WORKDAYS = "1,2,3,4,5";

/** Sačuvano pravilo nazad u izbor na ekranu. */
export function toRepeatChoice({ freq, weekdays, monthDay, endsOn }: RepeatRule): RepeatChoice {
  const days = weekdays ?? [];
  const kind = freq === "monthly" ? "monthly" : days.join() === ALL_DAYS ? "daily" : days.join() === WORKDAYS ? "workdays" : days.length === 1 ? "weekly" : "days";
  return { kind, days, monthDay, endsOn };
}

/** „pet, 1. jan 2027. u 18:00“. Uvek datum, a ne „sutra“, jer se čita i kasnije. */
export const formatReminderDate = (at: LocalTime, today: Day): string => `${formatShortDay(dayOf(at), today)} u ${timeOf(at)}`;

/** „danas“, „petak, 1. januar 2027.“ */
export const nameDate = (day: Day, today: Day): string => (day === today ? "danas" : day === addDays(today, 1) ? "sutra" : formatDay(day, today));

/** „danas u 18:00“, „petak, 1. januar 2027. u 09:00“ */
export const formatReminder = (at: LocalTime, now: LocalTime): string => `${nameDate(dayOf(at), dayOf(now))} u ${timeOf(at)}`;
