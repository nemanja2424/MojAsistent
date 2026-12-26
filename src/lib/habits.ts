import "server-only";
import type { Day } from "./day";
import { db } from "./db";
import { historyStart } from "./habit-schedule";
import type { User } from "./session";
import type { Habit } from "./types";

// Navike su uvek lične: svaki nalog vidi samo svoje.

/** Urađeni dani su od dana `from`. */
export async function getHabits(user: User, today: Day, from: Day = historyStart(today)): Promise<Habit[]> {
  const { rows } = await db().query<Habit>(
    `SELECT h.id, h.name, h.schedule, h.weekdays, h.weekly_target AS "weeklyTarget",
            a.id AS "areaId", a.name AS "areaName", h.started_on AS "startedOn",
            ARRAY(SELECT l.day::text FROM habit_logs l WHERE l.habit_id = h.id AND l.day >= $2 ORDER BY l.day) AS days
     FROM habits h LEFT JOIN areas a ON a.id = h.area_id AND (a.owner_id IS NULL OR a.owner_id = $1)
     WHERE h.archived_at IS NULL AND h.owner_id = $1
     ORDER BY h.sort_order, h.id`,
    [user.id, from],
  );
  return rows;
}

/** Nazivi navika ovog naloga, bez arhiviranih. */
export async function getHabitNames(user: User, ids: string[]): Promise<{ id: string; name: string }[]> {
  if (ids.length === 0) return [];
  const { rows } = await db().query<{ id: string; name: string }>(
    "SELECT id, name FROM habits WHERE id = ANY ($2::bigint[]) AND owner_id = $1 AND archived_at IS NULL",
    [user.id, ids],
  );
  return rows;
}

export type ArchivedHabit = { id: string; name: string };

export async function getArchivedHabits(user: User): Promise<ArchivedHabit[]> {
  const { rows } = await db().query<ArchivedHabit>(
    "SELECT id, name FROM habits WHERE archived_at IS NOT NULL AND owner_id = $1 ORDER BY archived_at DESC",
    [user.id],
  );
  return rows;
}
