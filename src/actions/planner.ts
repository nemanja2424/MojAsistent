"use server";

import type { PlannerRef } from "@/lib/planner-refs";
import { getHabits } from "@/lib/habits";
import { getItem } from "@/lib/items";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
import type { Habit, Item } from "@/lib/types";
import { isId } from "@/lib/validation";

export type OpenedRef = { item: Item } | { habit: Habit } | { error: string };

/** Obaveza ili navika iz Rajkinog odgovora, kakva je sada. */
export async function openRef(kind: PlannerRef["kind"], id: string): Promise<OpenedRef> {
  const user = await requireSession();
  if (isId(id) && kind === "task") {
    const item = await getItem(user, id);
    if (item) return { item };
  }
  if (isId(id) && kind === "habit") {
    const habit = (await getHabits(user, await getToday(user))).find((other) => other.id === id);
    if (habit) return { habit };
  }
  // Ista poruka i kad je tuđa privatna, da se ne otkrije da postoji.
  return { error: kind === "habit" ? "Ova navika je obrisana ili arhivirana." : "Ova stavka više ne postoji." };
}
