import "server-only";
import { cache } from "react";
import { currentDay, type Time } from "./day";
import { db } from "./db";
import type { Area } from "./types";

type Settings = { dayEndsAt: Time; timezone: string };

export const getSettings = cache(async (): Promise<Settings> => {
  const { rows } = await db().query<Settings>(
    `SELECT left(day_ends_at::text, 5) AS "dayEndsAt", timezone FROM settings`,
  );
  return rows[0];
});

export async function getToday() {
  const settings = await getSettings();
  return currentDay(new Date(), settings.timezone, settings.dayEndsAt);
}

/** Sve oblasti, i arhivirane. */
export const getAreas = cache(async (): Promise<Area[]> => {
  const { rows } = await db().query<Area>(
    "SELECT id, name, archived_at IS NOT NULL AS archived FROM areas ORDER BY sort_order, id",
  );
  return rows;
});
