"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { historyStart } from "@/lib/habit-schedule";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
import type { ActionResult, HabitInput } from "@/lib/types";
import { checkHabit, isDay, isId } from "@/lib/validation";

const MISSING = "Ova navika više ne postoji.";

const done = (): ActionResult => {
  revalidatePath("/", "layout");
  return {};
};

const values = (habit: HabitInput) => [
  habit.name, habit.areaId, habit.schedule, habit.weekdays, habit.weeklyTarget,
];

export async function createHabit(input: HabitInput): Promise<ActionResult> {
  const user = await requireSession();
  const habit = checkHabit(input);
  if (habit.error !== undefined) return { error: habit.error };
  await db().query(
    `INSERT INTO habits (name, area_id, schedule, weekdays, weekly_target, owner_id, started_on, sort_order)
     VALUES ($1, (SELECT a.id FROM areas a WHERE a.id = $2 AND (a.owner_id IS NULL OR a.owner_id = $6)),
             $3, $4, $5, $6, $7, (SELECT coalesce(max(sort_order), 0) + 1 FROM habits WHERE owner_id = $6))`,
    [...values(habit.value), user.id, await getToday(user)],
  );
  return done();
}

export async function updateHabit(id: string, input: HabitInput): Promise<ActionResult> {
  const user = await requireSession();
  const habit = checkHabit(input);
  if (habit.error !== undefined) return { error: habit.error };
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    `UPDATE habits SET name = $1, schedule = $3, weekdays = $4, weekly_target = $5,
       area_id = (SELECT a.id FROM areas a WHERE a.id = $2 AND (a.owner_id IS NULL OR a.owner_id = $6))
     WHERE id = $7 AND owner_id = $6`,
    [...values(habit.value), user.id, id],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Zadaje se konačno stanje, a ne „promeni“, pa ponovljen zahtev ne pravi grešku. */
export async function setHabitDone(id: string, day: string, isDone: boolean): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const today = await getToday(user);
  if (!isDay(day) || day > today || day < historyStart(today)) return { error: "Ovaj dan ne može da se menja." };
  if (isDone) {
    await db().query(
      `INSERT INTO habit_logs (habit_id, day) SELECT id, $2::date FROM habits WHERE id = $1 AND owner_id = $3
       ON CONFLICT (habit_id, day) DO NOTHING`,
      [id, day, user.id],
    );
  } else {
    await db().query(
      "DELETE FROM habit_logs WHERE day = $2 AND habit_id = (SELECT id FROM habits WHERE id = $1 AND owner_id = $3)",
      [id, day, user.id],
    );
  }
  return done();
}

export async function setHabitArchived(id: string, archived: boolean): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    "UPDATE habits SET archived_at = CASE WHEN $2::boolean THEN now() END WHERE id = $1 AND owner_id = $3",
    [id, archived === true, user.id],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Briše i celu istoriju. Dozvoljeno samo za arhivirane navike. */
export async function deleteHabit(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  await db().query("DELETE FROM habits WHERE id = $1 AND archived_at IS NOT NULL AND owner_id = $2", [id, user.id]);
  return done();
}
