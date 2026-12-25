import { addDays, calendarDate, formatDay, formatMonth, logicalDay, startOfWeek, timeOrder, weekday, type Day } from "./day";
import type { Item } from "./types";

/** `more`: koliko još termina iste obaveze ima u grupi, po id-ju prikazane stavke. */
export type PlanGroup = { title: string; subtitle?: string; items: Item[]; showDate: boolean; more: Map<string, number> };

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

/** Novi datumi: isti dan u nedelji, prvi od `from` pa nadalje. Vreme ostaje. */
export function moveForward(items: Item[], from: Day, dayEndsAt: string) {
  return items.flatMap((item) => {
    const day = itemDay(item, dayEndsAt);
    if (!day) return [];
    const { id, dueTime, endTime } = item;
    const next = addDays(from, (weekday(day) - weekday(from) + 7) % 7);
    return [{ id, dueDate: calendarDate(next, dueTime, dayEndsAt), dueTime, endTime }];
  });
}

/** Zadaci posle današnjeg dana, po grupama. Prazne grupe se izostavljaju. */
export function groupPlan(tasks: Item[], today: Day, dayEndsAt: string): PlanGroup[] {
  const tomorrow = addDays(today, 1);
  const nextWeek = addDays(startOfWeek(today), 7);
  const weekAfter = addDays(nextWeek, 7);
  const groups = new Map<string, PlanGroup>([
    ["tomorrow", { title: "Sutra", subtitle: formatDay(tomorrow, today), items: [], showDate: false, more: new Map() }],
    ["week", { title: "Ove nedelje", items: [], showDate: true, more: new Map() }],
    ["next", { title: "Sledeće nedelje", items: [], showDate: true, more: new Map() }],
  ]);
  const undated: PlanGroup = { title: "Bez datuma", items: [], showDate: false, more: new Map() };

  for (const item of sortItems(tasks, dayEndsAt)) {
    const day = itemDay(item, dayEndsAt);
    if (!day) {
      undated.items.push(item);
      continue;
    }
    if (day <= today) continue;
    const key = day === tomorrow ? "tomorrow" : day < nextWeek ? "week" : day < weekAfter ? "next" : day.slice(0, 7);
    if (!groups.has(key)) {
      groups.set(key, { title: formatMonth(day, today), items: [], showDate: true, more: new Map() });
    }
    const group = groups.get(key)!;
    // U kasnijim mesecima se vidi samo prvi termin, da stalne obaveze ne zatrpaju listu.
    const shown = day >= weekAfter && item.series && group.items.find((other) => other.series?.id === item.series!.id);
    if (shown) group.more.set(shown.id, (group.more.get(shown.id) ?? 0) + 1);
    else group.items.push(item);
  }
  return [...groups.values(), undated].filter((group) => group.items.length > 0);
}
