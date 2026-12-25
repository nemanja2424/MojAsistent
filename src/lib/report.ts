import "server-only";
import { addDays, type Day } from "./day";
import { isDue, isPlanned } from "./habit-schedule";
import { getHabits } from "./habits";
import { getDone, getItemsBetween, getOpenItems } from "./items";
import { itemDay, sortItems, splitDay } from "./plan";
import type { User } from "./session";
import type { Habit, Item } from "./types";

export type DayReport = {
  day: Day;
  open: Item[];
  done: Item[];
  habits: Habit[];
  /** Nezavršeno iz dana pre jučerašnjeg. */
  older: Item[];
};

/** Šta je bilo juče: završeno, ostalo i navike. */
export async function getYesterdayReport(user: User, today: Day): Promise<DayReport> {
  const day = addDays(today, -1);
  const [planned, doneThatDay, habits, allOpen] = await Promise.all([
    getItemsBetween(user, day, today), getDone(user, day, today), getHabits(user, today),
    getOpenItems(user),
  ]);
  return {
    day,
    ...splitDay(planned, doneThatDay, day, user.dayEndsAt),
    // Navika sa nedeljnim ciljem se ne računa kao propuštena ako je cilj već ispunjen.
    habits: habits.filter((habit) => isPlanned(habit, day) && isDue(habit, day)),
    older: sortItems(allOpen.filter((item) => (itemDay(item, user.dayEndsAt) ?? day) < day), user.dayEndsAt),
  };
}

/** Samo jučerašnji dan: "Završeno 5 · Ostalo 2 · Navike 1 od 3", ili null ako juče nije bilo ničega. */
export function summarizeReport({ day, open, done, habits }: DayReport): string | null {
  const parts = [
    open.length + done.length > 0 && `Završeno ${done.length}`,
    open.length > 0 && `Ostalo ${open.length}`,
    habits.length > 0 && `Navike ${habits.filter((habit) => habit.days.includes(day)).length} od ${habits.length}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Obaveštenje stoji od početka novog dana dok se izveštaj ne otvori ili obaveštenje ne skloni. */
export const isReportNew = (user: User, today: Day) => user.reportSeenOn === null || user.reportSeenOn < today;
