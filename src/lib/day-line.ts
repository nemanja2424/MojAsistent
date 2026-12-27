import type { Time } from "./day.ts";
import { plural } from "./speech.ts";

// Pozdrav i jedna rečenica o danu na ekranu za nov chat. Sastavlja ih aplikacija, bez modela.

export const greet = (time: Time) => (time >= "04:00" && time < "10:00" ? "Dobro jutro" : time >= "10:00" && time < "18:00" ? "Dobar dan" : "Dobro veče");

export type DayState = {
  /** Današnje otvorene obaveze. */
  open: { title: string; dueTime: Time | null }[];
  /** Koliko je danas već završeno. */
  done: number;
  /** Navike planirane za danas koje još nisu štiklirane. */
  habits: number;
};

const MAX_TITLE = 40;

/** Prazno kad za danas nema ničega. Pre podne kaže šta čeka, a kasnije šta je ostalo. */
export function describeDay({ open, done, habits }: DayState, time: Time): string {
  if (open.length + habits === 0) return done > 0 ? "Sve za danas je završeno." : "";
  const first = open.length || habits;
  const left = [
    open.length > 0 && `${open.length} ${plural(open.length, "obaveza", "obaveze", "obaveza")}`,
    habits > 0 && `${habits} ${plural(habits, "navika", "navike", "navika")}`,
  ].filter(Boolean).join(" i ");
  const line = time >= "04:00" && time < "12:00" ? `Danas te ${plural(first, "čeka", "čekaju", "čeka")} ${left}.` : `Za danas ${plural(first, "je ostala", "su ostale", "je ostalo")} ${left}.`;
  const next = open.filter(({ dueTime }) => dueTime !== null && dueTime >= time).sort((one, other) => one.dueTime!.localeCompare(other.dueTime!))[0];
  if (!next) return line;
  const title = next.title.length > MAX_TITLE ? `${next.title.slice(0, MAX_TITLE).trimEnd()}…` : next.title;
  return `${line} U ${next.dueTime} je „${title}“.`;
}
