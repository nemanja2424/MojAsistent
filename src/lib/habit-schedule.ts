import { addDays, startOfWeek, weekday, type Day } from "./day.ts";
import type { Habit, HabitInput } from "./types";

/** Pola godine. */
export const HISTORY_WEEKS = 26;

export const historyStart = (today: Day): Day => addDays(startOfWeek(today), -7 * (HISTORY_WEEKS - 1));

const SHORT_DAYS = ["pon", "uto", "sre", "čet", "pet", "sub", "ned"];

export function describeSchedule(habit: Pick<HabitInput, "schedule" | "weekdays" | "weeklyTarget">): string {
  if (habit.schedule === "daily") return "Svaki dan";
  if (habit.schedule === "weekdays") return (habit.weekdays ?? []).map((day) => SHORT_DAYS[day - 1]).join(", ");
  return habit.weeklyTarget === 1 ? "Jednom nedeljno" : `${habit.weeklyTarget} puta nedeljno`;
}

export function weekProgress(habit: Habit, today: Day): { done: number; target: number } {
  const week = Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(today), index));
  const done = week.filter((day) => habit.days.includes(day)).length;
  if (habit.schedule === "weekly_count") return { done, target: habit.weeklyTarget ?? 1 };
  // U prvoj nedelji se ne traže dani pre nego što je navika dodata.
  const target = week.filter(
    (day) => day >= habit.startedOn && (habit.schedule === "daily" || habit.weekdays?.includes(weekday(day))),
  ).length;
  return { done, target };
}

export function formatProgress({ done, target }: { done: number; target: number }): string {
  return target > 0 ? `${done} od ${target} ove nedelje` : done > 0 ? `${done} ove nedelje` : "Počinje sledeće nedelje";
}

/** Da li je navika mogla da se radi tog dana. Obavljena se uvek vidi. */
export function isPlanned(habit: Habit, day: Day): boolean {
  if (habit.days.includes(day)) return true;
  if (day < habit.startedOn) return false;
  return habit.schedule !== "weekdays" || Boolean(habit.weekdays?.includes(weekday(day)));
}

/** Da li se navika vidi na ekranu Danas. Urađena ostaje, da bi mogla da se poništi. */
export function isDue(habit: Habit, today: Day): boolean {
  if (habit.days.includes(today)) return true;
  if (habit.schedule === "daily") return true;
  if (habit.schedule === "weekdays") return habit.weekdays?.includes(weekday(today)) ?? false;
  const { done, target } = weekProgress(habit, today);
  return done < target;
}
