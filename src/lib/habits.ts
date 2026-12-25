import "server-only";
import type { Day } from "./day";
import { db } from "./db";
import { historyStart } from "./habit-schedule";
import type { Habit } from "./types";

export async function getHabits(today: Day): Promise<Habit[]> {
  const { rows } = await db().query<Habit>(
    `SELECT h.id, h.name, h.schedule, h.weekdays, h.weekly_target AS "weeklyTarget",
            h.area_id AS "areaId", a.name AS "areaName", h.started_on AS "startedOn",
            ARRAY(SELECT l.day::text FROM habit_logs l WHERE l.habit_id = h.id AND l.day >= $1 ORDER BY l.day) AS days
     FROM habits h LEFT JOIN areas a ON a.id = h.area_id
     WHERE h.archived_at IS NULL
     ORDER BY h.sort_order, h.id`,
    [historyStart(today)],
  );
  return rows;
}

export type ArchivedHabit = { id: string; name: string };

export async function getArchivedHabits(): Promise<ArchivedHabit[]> {
  const { rows } = await db().query<ArchivedHabit>(
    "SELECT id, name FROM habits WHERE archived_at IS NOT NULL ORDER BY archived_at DESC",
  );
  return rows;
}
