/** Datum u obliku "YYYY-MM-DD". */
export type Day = string;
/** Vreme u obliku "HH:MM". */
export type Time = string;

// Nazivi su ispisani ručno, jer telefon ne mora da ima srpsku latinicu, pa bi se server i telefon razlikovali.
const WEEKDAYS = ["ponedeljak", "utorak", "sreda", "četvrtak", "petak", "subota", "nedelja"];
const MONTHS = [
  "januar", "februar", "mart", "april", "maj", "jun",
  "jul", "avgust", "septembar", "oktobar", "novembar", "decembar",
];

/** Koliko dana unazad pokazuje Vremeplov. */
export const PAST_DAYS = 7;

const toUtc = (day: Day) => new Date(`${day}T00:00:00Z`);
const fromUtc = (date: Date): Day => date.toISOString().slice(0, 10);

export function isValidDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = toUtc(value);
  return !Number.isNaN(date.getTime()) && fromUtc(date) === value;
}

/** Vraća null ako datum ne postoji, npr. 31. februar. */
export function makeDay(year: number, month: number, date: number): Day | null {
  const day = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
  return isValidDay(day) ? day : null;
}

export function addDays(day: Day, amount: number): Day {
  const date = toUtc(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return fromUtc(date);
}

export function endOfMonth(day: Day): Day {
  const date = toUtc(day);
  return fromUtc(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)));
}

/** 31. januar + 1 mesec je poslednji dan februara. */
export function addMonths(day: Day, amount: number): Day {
  const date = toUtc(day);
  const first = fromUtc(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1)));
  const last = endOfMonth(first);
  const wanted = `${first.slice(0, 8)}${day.slice(8)}`;
  return wanted > last ? last : wanted;
}

/** 1 = ponedeljak ... 7 = nedelja */
export const weekday = (day: Day): number => toUtc(day).getUTCDay() || 7;

export const startOfWeek = (day: Day): Day => addDays(day, 1 - weekday(day));

/** Kalendarski datum i vreme u zadatoj vremenskoj zoni. */
export function localNow(now: Date, timezone: string): { date: Day; time: Time } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/**
 * Dan kome termin pripada. Pre `dayEndsAt` ("HH:MM" ili "HH:MM:SS") još traje prethodni dan,
 * pa se 01:30 računa u juče.
 */
export function logicalDay(date: Day, time: Time | null, dayEndsAt: string): Day {
  return time !== null && time < dayEndsAt.slice(0, 5) ? addDays(date, -1) : date;
}

/** Obrnuto od `logicalDay`: stvarni datum termina koji treba da se vidi pod danom `day`. */
export function calendarDate(day: Day, time: Time | null, dayEndsAt: string): Day {
  return time !== null && time < dayEndsAt.slice(0, 5) ? addDays(day, 1) : day;
}

/** Dan koji trenutno traje. */
export function currentDay(now: Date, timezone: string, dayEndsAt: string): Day {
  const { date, time } = localNow(now, timezone);
  return logicalDay(date, time, dayEndsAt);
}

/** Redosled u toku dana: 01:00 dolazi posle 23:00, a stavke bez vremena su na kraju. */
export function timeOrder(time: Time | null, dayEndsAt: string): number {
  if (time === null) return Infinity;
  const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  return time < dayEndsAt.slice(0, 5) ? minutes + 24 * 60 : minutes;
}

const yearSuffix = (day: Day, today?: Day) =>
  today && day.slice(0, 4) !== today.slice(0, 4) ? ` ${day.slice(0, 4)}.` : "";

/** "2026-12-25" -> "petak, 25. decembar". Godina se dodaje kad nije ista kao u `today`. */
export function formatDay(day: Day, today?: Day): string {
  return `${WEEKDAYS[weekday(day) - 1]}, ${Number(day.slice(8))}. ${MONTHS[Number(day.slice(5, 7)) - 1]}${yearSuffix(day, today)}`;
}

/** "2026-12-25" -> "pet, 25. dec" */
export function formatShortDay(day: Day, today: Day): string {
  const month = MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3);
  return `${WEEKDAYS[weekday(day) - 1].slice(0, 3)}, ${Number(day.slice(8))}. ${month}${yearSuffix(day, today)}`;
}

/** "dec" */
export const shortMonth = (day: Day): string => MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3);

/** "21–27. decembar", a preko dva meseca "28. dec – 3. jan" */
export function formatWeek(monday: Day, today: Day): string {
  const sunday = addDays(monday, 6);
  if (monday.slice(0, 7) === sunday.slice(0, 7)) {
    return `${Number(monday.slice(8))}–${Number(sunday.slice(8))}. ${MONTHS[Number(monday.slice(5, 7)) - 1]}${yearSuffix(monday, today)}`;
  }
  return [monday, sunday].map((day) => formatShortDay(day, today).slice(5)).join(" – ");
}

/** "2027-02-14" -> "Februar 2027." Godina se izostavlja ako je tekuća. */
export function formatMonth(day: Day, today: Day): string {
  const month = MONTHS[Number(day.slice(5, 7)) - 1];
  return `${month[0].toUpperCase()}${month.slice(1)}${yearSuffix(day, today)}`;
}
