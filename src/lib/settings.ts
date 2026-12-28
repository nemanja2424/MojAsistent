import "server-only";
import { cache } from "react";
import { currentDay, localNow, type Day } from "./day";
import { db } from "./db";
import { readSettings, type RajkaSettings } from "./rajka-settings";
import { toLocalTime, type LocalTime } from "./reminder";
import type { User } from "./session";
import type { Area } from "./types";

export const getTimezone = cache(async (): Promise<string> => {
  const { rows } = await db().query<{ timezone: string }>("SELECT timezone FROM settings");
  return rows[0].timezone;
});

export async function getToday(user: User): Promise<Day> {
  return currentDay(new Date(), await getTimezone(), user.dayEndsAt);
}

/** Koliko je sada na satu, za podsetnike. */
export const getNow = async (): Promise<LocalTime> => toLocalTime(localNow(new Date(), await getTimezone()));

/** U upitu: da li je vlasnik uključio kanale. Kad nije, „Sve“, kanali i poslovi se nigde ne vide, a ostaju sačuvani. */
export const CHANNELS_ON = "(SELECT has_channels FROM settings)";

export const getHasChannels = cache(async (): Promise<boolean> => {
  const { rows } = await db().query<{ isOn: boolean }>(`SELECT ${CHANNELS_ON} AS "isOn"`);
  return rows[0].isOn;
});

export async function getRajkaSettings(user: User): Promise<RajkaSettings> {
  const { rows } = await db().query<{ data: unknown }>("SELECT data FROM rajka_settings WHERE user_id = $1", [user.id]);
  return readSettings(rows[0]?.data);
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
