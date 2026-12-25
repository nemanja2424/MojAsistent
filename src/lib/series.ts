import "server-only";
import { cache } from "react";
import { db } from "./db";
import type { User } from "./session";
import type { Series } from "./types";

/** Koliko dana unapred postoje termini stalnih obaveza. */
export const SERIES_DAYS = 92;

/**
 * Dopunjava termine za naredna tri meseca. `generated_until` pamti dokle se stiglo, pa se obrisan termin
 * ne vraća, a ponovljen ili istovremen poziv ne pravi duplikate.
 */
export const ensureOccurrences = cache(async (): Promise<void> => {
  await db().query(
    `WITH due AS (
       SELECT s.*, u.day_ends_at,
              least(greatest(current_date, s.starts_on) + ${SERIES_DAYS}, coalesce(s.ends_on, 'infinity'::date)) AS horizon
       FROM series s JOIN users u ON u.id = s.owner_id
       WHERE s.generated_until < least(greatest(current_date, s.starts_on) + ${SERIES_DAYS}, coalesce(s.ends_on, 'infinity'::date))
       FOR UPDATE OF s
     ), added AS (
       INSERT INTO items (owner_id, is_private, kind, title, note, area_id, due_date, due_time, end_time,
                          series_id, occurrence_date)
       SELECT d.owner_id, d.is_private, d.kind, d.title, d.note, d.area_id,
              g.day::date + CASE WHEN d."time" < d.day_ends_at THEN 1 ELSE 0 END, d."time", d.end_time, d.id, g.day::date
       FROM due d
       CROSS JOIN LATERAL generate_series(
         greatest(d.starts_on, d.generated_until + 1)::timestamp, d.horizon::timestamp, interval '1 day') AS g(day)
       WHERE CASE d.freq
         WHEN 'weekly' THEN extract(isodow FROM g.day)::int = ANY (d.weekdays)
         ELSE extract(day FROM g.day)::int
              = least(d.month_day, extract(day FROM date_trunc('month', g.day) + interval '1 month - 1 day')::int)
       END
       ON CONFLICT (series_id, occurrence_date) DO NOTHING
     )
     UPDATE series s SET generated_until = due.horizon FROM due WHERE s.id = due.id`,
  );
});

/** Stalne obaveze koje još traju, sa sledećim otvorenim terminom. */
export async function getSeries(user: User): Promise<Series[]> {
  const { rows } = await db().query<Series>(
    `SELECT s.id, s.title, s.is_private AS "isPrivate", s.owner_id AS "ownerId", o.name AS "ownerName",
            a.id AS "areaId", a.name AS "areaName",
            s.freq, s.weekdays, s.month_day AS "monthDay", s.ends_on AS "endsOn", left(s."time"::text, 5) AS "time"
     FROM series s
     JOIN users o ON o.id = s.owner_id
     LEFT JOIN areas a ON a.id = s.area_id AND (a.owner_id IS NULL OR a.owner_id = $1)
     WHERE (s.owner_id = $1 OR NOT s.is_private) AND (s.ends_on IS NULL OR s.ends_on > current_date)
     ORDER BY lower(s.title), s.id`,
    [user.id],
  );
  return rows;
}
