import { addDays, endOfMonth, formatShortDay, weekday, type Day } from "./day.ts";

/** Pravilo kako stoji u bazi. */
export type RepeatRule = {
  freq: "weekly" | "monthly";
  /** 1 = ponedeljak ... 7 = nedelja; samo za "weekly" */
  weekdays: number[] | null;
  /** Samo za "monthly". 31 u kraćem mesecu znači poslednji dan. */
  monthDay: number | null;
  /** Poslednji dan, ili null ako nema kraja. */
  endsOn: Day | null;
};

export type RepeatKind = "daily" | "workdays" | "weekly" | "monthly" | "days";

/** Izbor na ekranu. "weekly" i "monthly" prate izabrani datum. */
export type RepeatChoice = {
  kind: RepeatKind;
  days: number[];
  /** Zadato tekstom, npr. „svakog 31.“; inače se uzima iz datuma. */
  monthDay: number | null;
  endsOn: Day | null;
};

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const WORKDAYS = [1, 2, 3, 4, 5];
const EACH = [
  "Svakog ponedeljka", "Svakog utorka", "Svake srede", "Svakog četvrtka", "Svakog petka", "Svake subote", "Svake nedelje",
];
const SHORT = ["pon", "uto", "sre", "čet", "pet", "sub", "ned"];

export function toRule(choice: RepeatChoice, firstDay: Day): RepeatRule {
  const { kind, endsOn } = choice;
  if (kind === "monthly") {
    return { freq: "monthly", weekdays: null, monthDay: choice.monthDay ?? Number(firstDay.slice(8)), endsOn };
  }
  const weekdays =
    kind === "daily" ? EVERY_DAY : kind === "workdays" ? WORKDAYS : kind === "days" ? choice.days : [weekday(firstDay)];
  return { freq: "weekly", weekdays, monthDay: null, endsOn };
}

function matches(rule: RepeatRule, day: Day): boolean {
  if (rule.freq === "weekly") return rule.weekdays?.includes(weekday(day)) ?? false;
  return Number(day.slice(8)) === Math.min(rule.monthDay ?? 1, Number(endOfMonth(day).slice(8)));
}

/** Prvi termin od `from` pa nadalje. */
export function firstOccurrence(rule: RepeatRule, from: Day): Day {
  for (let offset = 0; offset < 62; offset++) {
    const day = addDays(from, offset);
    if (matches(rule, day)) return day;
  }
  return from;
}

export function describeRule({ freq, weekdays, monthDay, endsOn }: RepeatRule, today: Day): string {
  const days = weekdays ?? [];
  const text =
    freq === "monthly" ? `Svakog ${monthDay}. u mesecu`
    : days.length === 7 ? "Svakog dana"
    : days.join() === WORKDAYS.join() ? "Radnim danima"
    : days.length === 1 ? EACH[days[0] - 1]
    : `Svake nedelje: ${days.map((day) => SHORT[day - 1]).join(", ")}`;
  return endsOn ? `${text}, do ${formatShortDay(endsOn, today)}` : text;
}
