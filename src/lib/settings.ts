import "server-only";
import { cache } from "react";
import { currentDay, type Day } from "./day";
import { db } from "./db";
import type { User } from "./session";
import type { Area } from "./types";

export const getTimezone = cache(async (): Promise<string> => {
  const { rows } = await db().query<{ timezone: string }>("SELECT timezone FROM settings");
  return rows[0].timezone;
});

export async function getToday(user: User): Promise<Day> {
  return currentDay(new Date(), await getTimezone(), user.dayEndsAt);
}

/** Zajedničke oblasti i sopstvene, i arhivirane. */
export async function getAreas(user: User): Promise<Area[]> {
  const { rows } = await db().query<Area>(
    `SELECT id, name, archived_at IS NOT NULL AS archived, owner_id IS NOT NULL AS "isPrivate"
     FROM areas WHERE owner_id IS NULL OR owner_id = $1
     ORDER BY sort_order, id`,
    [user.id],
  );
  return rows;
}
