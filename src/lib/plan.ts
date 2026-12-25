import { addDays, formatDay, formatMonth, logicalDay, startOfWeek, timeOrder, type Day } from "./day";
import type { Item } from "./types";

export type PlanGroup = { title: string; subtitle?: string; items: Item[]; showDate: boolean };

/** Dan pod kojim se stavka vidi, ili null ako nema datum. */
export const itemDay = (item: Item, dayEndsAt: string): Day | null =>
  item.dueDate && logicalDay(item.dueDate, item.dueTime, dayEndsAt);

/** Po danu, pa po vremenu. Stavke bez datuma su na kraju, po redu dodavanja. */
export function sortItems(items: Item[], dayEndsAt: string): Item[] {
  return items.toSorted((a, b) => {
    const dayA = itemDay(a, dayEndsAt) ?? "9999";
    const dayB = itemDay(b, dayEndsAt) ?? "9999";
    if (dayA !== dayB) return dayA < dayB ? -1 : 1;
    const timeA = timeOrder(a.dueTime, dayEndsAt);
    const timeB = timeOrder(b.dueTime, dayEndsAt);
    if (timeA !== timeB) return timeA < timeB ? -1 : 1;
    return Number(a.id) - Number(b.id);
  });
}

/** Zadaci posle današnjeg dana, po grupama. Prazne grupe se izostavljaju. */
export function groupPlan(tasks: Item[], today: Day, dayEndsAt: string): PlanGroup[] {
  const tomorrow = addDays(today, 1);
  const nextWeek = addDays(startOfWeek(today), 7);
  const weekAfter = addDays(nextWeek, 7);
  const groups = new Map<string, PlanGroup>([
    ["tomorrow", { title: "Sutra", subtitle: formatDay(tomorrow, today), items: [], showDate: false }],
    ["week", { title: "Ove nedelje", items: [], showDate: true }],
    ["next", { title: "Sledeće nedelje", items: [], showDate: true }],
  ]);
  const undated: PlanGroup = { title: "Bez datuma", items: [], showDate: false };

  for (const item of sortItems(tasks, dayEndsAt)) {
    const day = itemDay(item, dayEndsAt);
    if (!day) {
      undated.items.push(item);
      continue;
    }
    if (day <= today) continue;
    const key = day === tomorrow ? "tomorrow" : day < nextWeek ? "week" : day < weekAfter ? "next" : day.slice(0, 7);
    if (!groups.has(key)) groups.set(key, { title: formatMonth(day, today), items: [], showDate: true });
    groups.get(key)!.items.push(item);
  }
  return [...groups.values(), undated].filter((group) => group.items.length > 0);
}
