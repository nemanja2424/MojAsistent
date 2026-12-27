import "server-only";
import { cache } from "react";
import type { PoolClient } from "pg";
import type { Day } from "./day";
import { db } from "./db";
import { remindAt } from "./reminder";
import type { RepeatRule } from "./repeat";
import type { User } from "./session";
import type { ItemInput, Series } from "./types";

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
                          series_id, occurrence_date, remind_at)
       SELECT d.owner_id, d.is_private, d.kind, d.title, d.note, d.area_id,
              c.due_date, d."time", d.end_time, d.id, g.day::date, c.due_date + d.remind_days + d.remind_time
       FROM due d
       CROSS JOIN LATERAL generate_series(
         greatest(d.starts_on, d.generated_until + 1)::timestamp, d.horizon::timestamp, interval '1 day') AS g(day)
       CROSS JOIN LATERAL (SELECT g.day::date + CASE WHEN d."time" < d.day_ends_at THEN 1 ELSE 0 END AS due_date) c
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

// --- izmene, iste kad ih radi korisnik i kad ih radi Rajka ---

type Client = Pick<PoolClient, "query">;

/** Od otvorene sopstvene obaveze pravi stalnu, a ona ostaje kao prvi termin. Vraća id ponavljanja, ili null kad ne može. */
export async function startRepeating(client: Client, userId: string, itemId: string, item: ItemInput, rule: RepeatRule, startsOn: Day, yesterday: Day): Promise<string | null> {
  const { kind, title, note, isPrivate, areaId, dueDate, dueTime, endTime } = item;
  const { freq, weekdays, monthDay, endsOn } = rule;
  const { rows } = await client.query<{ id: string }>(
    `WITH target AS (
       SELECT id FROM items WHERE id = $2 AND owner_id = $1 AND status = 'open' AND series_id IS NULL FOR UPDATE
     ), rule AS (
       INSERT INTO series (owner_id, kind, title, note, is_private, area_id, "time", end_time,
                           freq, weekdays, month_day, starts_on, ends_on, generated_until, remind_days, remind_time)
       SELECT $1, $3, $4, $5, $6::boolean,
              (SELECT a.id FROM areas a WHERE a.id = $7 AND (a.owner_id IS NULL OR a.owner_id = $1)),
              $8::time, $9::time, $10, $11::int[], $12::int, $13::date, $14::date, greatest($13::date, $15::date),
              $17::timestamp::date - $16::date, $17::timestamp::time
       FROM target
       RETURNING id, area_id
     )
     UPDATE items i SET kind = $3, title = $4, note = $5, is_private = $6, area_id = rule.area_id,
       due_date = $16::date, due_time = $8, end_time = $9, remind_at = $17::timestamp, series_id = rule.id, occurrence_date = $13::date
     FROM target, rule WHERE i.id = target.id
     RETURNING i.series_id AS id`,
    [
      userId, itemId, kind, title, note, isPrivate, areaId, dueTime, endTime, freq, weekdays, monthDay, startsOn, endsOn,
      yesterday, dueDate, remindAt(item.reminder, item),
    ],
  );
  return rows[0]?.id ?? null;
}

/** Menja ovaj termin, pravilo i sve naredne otvorene termine. Datum se menja samo ovom terminu. Vraća broj promenjenih. */
export async function changeFollowing(client: Client, userId: string, itemId: string, item: ItemInput): Promise<number> {
  const { rowCount } = await client.query(
    `WITH target AS (
       SELECT i.id, i.series_id, i.occurrence_date, o.day_ends_at,
              CASE WHEN s.owner_id = $1 THEN $9::boolean ELSE s.is_private END AS is_private,
              CASE
                WHEN $10::bigint IS NULL AND EXISTS (SELECT 1 FROM areas x WHERE x.id = i.area_id AND x.owner_id <> $1)
                  THEN i.area_id
                ELSE (SELECT a.id FROM areas a WHERE a.id = $10::bigint AND (a.owner_id IS NULL OR a.owner_id = $1))
              END AS area_id
       FROM items i JOIN series s ON s.id = i.series_id JOIN users o ON o.id = s.owner_id
       WHERE i.id = $2 AND (i.owner_id = $1 OR NOT i.is_private) AND (s.owner_id = $1 OR NOT s.is_private)
     ), rule AS (
       UPDATE series s SET kind = $3, title = $4, note = $5, "time" = $7::time, end_time = $8::time,
                           is_private = t.is_private, area_id = t.area_id,
                           remind_days = $11::timestamp::date - $6::date, remind_time = $11::timestamp::time
       FROM target t WHERE s.id = t.series_id
     ), dates AS (
       SELECT i.id, CASE
         WHEN i.id = t.id THEN $6::date
         -- Termin koji je ranije pomeren zadržava svoj datum.
         WHEN i.due_date IS NULL
              OR i.due_date = i.occurrence_date + CASE WHEN i.due_time < t.day_ends_at THEN 1 ELSE 0 END
           THEN i.occurrence_date + CASE WHEN $7::time < t.day_ends_at THEN 1 ELSE 0 END
         ELSE i.due_date
       END AS due_date
       FROM items i JOIN target t ON i.series_id = t.series_id
     )
     UPDATE items i SET kind = $3, title = $4, note = $5, due_time = $7::time, end_time = $8::time,
       is_private = t.is_private, area_id = t.area_id,
       due_date = d.due_date, remind_at = d.due_date + ($11::timestamp::date - $6::date) + $11::timestamp::time
     FROM target t, dates d
     WHERE d.id = i.id AND i.series_id = t.series_id AND (i.owner_id = $1 OR NOT i.is_private)
       AND (i.id = t.id OR (i.occurrence_date > t.occurrence_date AND i.status = 'open'))`,
    [userId, itemId, item.kind, item.title, item.note, item.dueDate, item.dueTime, item.endTime, item.isPrivate, item.areaId, remindAt(item.reminder, item)],
  );
  return rowCount ?? 0;
}

/** Prekida ponavljanje posle dana `lastDay` i briše otvorene termine posle njega. Završeni ostaju. */
export async function endSeries(client: Client, id: string, lastDay: Day): Promise<void> {
  await client.query("DELETE FROM items WHERE series_id = $1 AND occurrence_date > $2 AND status = 'open'", [id, lastDay]);
  await client.query("DELETE FROM series WHERE id = $1 AND starts_on > $2", [id, lastDay]);
  await client.query("UPDATE series SET ends_on = least(coalesce(ends_on, $2::date), $2::date) WHERE id = $1", [id, lastDay]);
}
