import { addDays, calendarDate, formatDay, formatMonth, logicalDay, startOfWeek, timeOrder, weekday, type Day } from "./day";
import type { Item } from "./types";

/** `more`: ostali termini iste obaveze u grupi, po id-ju prikazane stavke. */
export type PlanGroup = {
  /** Stalna oznaka grupe, npr. "sutra" ili "2027-01". */
  key: string;
  title: string;
  subtitle?: string;
  items: Item[];
  showDate: boolean;
  more: Map<string, Item[]>;
};

/** Termini iste stalne obaveze, ili ista obaveza upisana za više datuma. */
const isSame = (a: Item, b: Item) =>
  a.series || b.series
    ? a.series?.id === b.series?.id
    : a.title.toLowerCase() === b.title.toLowerCase() &&
      a.areaId === b.areaId && a.ownerId === b.ownerId && a.isPrivate === b.isPrivate;

/** Sklapa stavku ispod iste obaveze koja je već u listi. Vraća false ako takve nema. */
function addToSame({ items, more }: Pick<PlanGroup, "items" | "more">, item: Item): boolean {
  const shown = items.find((other) => isSame(other, item));
  if (shown) more.set(shown.id, [...(more.get(shown.id) ?? []), item]);
  return Boolean(shown);
}

/** Lista u kojoj se ista obaveza vidi samo jednom. */
export function collapseSame(items: Item[]): Pick<PlanGroup, "items" | "more"> {
  const list = { items: [] as Item[], more: new Map<string, Item[]>() };
  for (const item of items) if (!addToSame(list, item)) list.items.push(item);
  return list;
}

/** Dan pod kojim se stavka vidi, ili null ako nema datum. */
export const itemDay = (item: Item, dayEndsAt: string): Day | null =>
  item.dueDate && logicalDay(item.dueDate, item.dueTime, dayEndsAt);

/** Šta je za taj dan ostalo otvoreno, a šta je završeno. Tu je i ono što je bilo za taj dan, a obeleženo je kasnije. */
export function splitDay(planned: Item[], doneThatDay: Item[], day: Day, dayEndsAt: string): { open: Item[]; done: Item[] } {
  const ofDay = sortItems(planned.filter((item) => itemDay(item, dayEndsAt) === day), dayEndsAt);
  const doneIds = new Set(doneThatDay.map((item) => item.id));
  return {
    open: ofDay.filter((item) => item.status === "open"),
    done: [...doneThatDay, ...ofDay.filter((item) => item.status === "done" && !doneIds.has(item.id))],
  };
}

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
    ["tomorrow", { key: "tomorrow", title: "Sutra", subtitle: formatDay(tomorrow, today), items: [], showDate: false, more: new Map() }],
    ["week", { key: "week", title: "Ove nedelje", items: [], showDate: true, more: new Map() }],
    ["next", { key: "next", title: "Sledeće nedelje", items: [], showDate: true, more: new Map() }],
  ]);
  const undated: PlanGroup = { key: "undated", title: "Bez datuma", items: [], showDate: false, more: new Map() };

  for (const item of sortItems(tasks, dayEndsAt)) {
    const day = itemDay(item, dayEndsAt);
    if (!day) {
      undated.items.push(item);
      continue;
    }
    if (day <= today) continue;
    const key = day === tomorrow ? "tomorrow" : day < nextWeek ? "week" : day < weekAfter ? "next" : day.slice(0, 7);
    if (!groups.has(key)) {
      groups.set(key, { key, title: formatMonth(day, today), items: [], showDate: true, more: new Map() });
    }
    const group = groups.get(key)!;
    // U kasnijim mesecima se vidi samo prvi termin, da iste obaveze ne zatrpaju listu.
    if (day < weekAfter || !addToSame(group, item)) group.items.push(item);
  }
  return [...groups.values(), undated].filter((group) => group.items.length > 0);
}
