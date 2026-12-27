"use server";

import type { PlannerRef } from "@/lib/planner-refs";
import { getHabits } from "@/lib/habits";
import { getItem } from "@/lib/items";
import { getReminder } from "@/lib/reminders";
import { requireSession } from "@/lib/session";
import { getNow, getToday } from "@/lib/settings";
import type { Habit, Item, Reminder } from "@/lib/types";
import { isId } from "@/lib/validation";

export type OpenedRef = { item: Item } | { habit: Habit } | { reminder: Reminder } | { error: string };

/** Obaveza, navika ili samostalan podsetnik iz Rajkinog odgovora, kakvi su sada. */
export async function openRef(kind: Exclude<PlannerRef["kind"], "chat">, id: string): Promise<OpenedRef> {
  const user = await requireSession();
  if (isId(id) && kind === "task") {
    const item = await getItem(user, id);
    if (item) return { item };
  }
  if (isId(id) && kind === "habit") {
    const habit = (await getHabits(user, await getToday(user))).find((other) => other.id === id);
    if (habit) return { habit };
  }
  if (isId(id) && kind === "reminder") {
    const reminder = await getReminder(user, id, await getNow());
    if (reminder) return { reminder };
  }
  // Ista poruka i kad je tuđa privatna, da se ne otkrije da postoji.
  return { error: kind === "habit" ? "Ova navika je obrisana ili arhivirana." : kind === "reminder" ? "Ovaj podsetnik više ne postoji." : "Ova stavka više ne postoji." };
}
