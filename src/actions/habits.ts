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
  await requireSession();
  const habit = checkHabit(input);
  if (habit.error !== undefined) return { error: habit.error };
  await db().query(
    `INSERT INTO habits (name, area_id, schedule, weekdays, weekly_target, started_on, sort_order)
     VALUES ($1, $2, $3, $4, $5, $6, (SELECT coalesce(max(sort_order), 0) + 1 FROM habits))`,
    [...values(habit.value), await getToday()],
  );
  return done();
}

export async function updateHabit(id: string, input: HabitInput): Promise<ActionResult> {
  await requireSession();
  const habit = checkHabit(input);
  if (habit.error !== undefined) return { error: habit.error };
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    "UPDATE habits SET name = $1, area_id = $2, schedule = $3, weekdays = $4, weekly_target = $5 WHERE id = $6",
    [...values(habit.value), id],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Zadaje se konačno stanje, a ne „promeni“, pa ponovljen zahtev ne pravi grešku. */
export async function setHabitDone(id: string, day: string, isDone: boolean): Promise<ActionResult> {
  await requireSession();
  if (!isId(id)) return { error: MISSING };
  const today = await getToday();
  if (!isDay(day) || day > today || day < historyStart(today)) return { error: "Ovaj dan ne može da se menja." };
  if (isDone) {
    await db().query(
      `INSERT INTO habit_logs (habit_id, day) SELECT id, $2::date FROM habits WHERE id = $1
       ON CONFLICT (habit_id, day) DO NOTHING`,
      [id, day],
    );
  } else {
    await db().query("DELETE FROM habit_logs WHERE habit_id = $1 AND day = $2", [id, day]);
  }
  return done();
}

export async function setHabitArchived(id: string, archived: boolean): Promise<ActionResult> {
  await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    "UPDATE habits SET archived_at = CASE WHEN $2::boolean THEN now() END WHERE id = $1",
    [id, archived === true],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Briše i celu istoriju. Dozvoljeno samo za arhivirane navike. */
export async function deleteHabit(id: string): Promise<ActionResult> {
  await requireSession();
  if (!isId(id)) return { error: MISSING };
  await db().query("DELETE FROM habits WHERE id = $1 AND archived_at IS NOT NULL", [id]);
  return done();
}
