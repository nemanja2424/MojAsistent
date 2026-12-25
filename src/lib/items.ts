import "server-only";
import type { Day } from "./day";
import { db } from "./db";
import { ensureOccurrences } from "./series";
import type { User } from "./session";
import type { Item, Suggestion } from "./types";

// U svakom upitu je $1 nalog koji gleda. Tuđa privatna oblast se ne otkriva ni na zajedničkoj stavci.
const SELECT_ITEM = `
  SELECT i.id, i.kind, i.title, i.note, i.status,
         a.id AS "areaId", a.name AS "areaName", i.due_date AS "dueDate",
         left(i.due_time::text, 5) AS "dueTime", left(i.end_time::text, 5) AS "endTime",
         i.is_private AS "isPrivate", i.owner_id AS "ownerId", o.name AS "ownerName",
         i.closed_by AS "closedById", c.name AS "closedByName",
         i.occurrence_date AS "occurrenceDate",
         CASE WHEN s.id IS NOT NULL THEN json_build_object('id', s.id::text, 'freq', s.freq, 'weekdays', s.weekdays,
           'monthDay', s.month_day, 'endsOn', s.ends_on) END AS series
  FROM items i
  JOIN users o ON o.id = i.owner_id
  LEFT JOIN series s ON s.id = i.series_id
  LEFT JOIN users c ON c.id = i.closed_by
  LEFT JOIN areas a ON a.id = i.area_id AND (a.owner_id IS NULL OR a.owner_id = $1)`;
const IS_VISIBLE = "(i.owner_id = $1 OR NOT i.is_private)";

export async function getOpenItems(user: User): Promise<Item[]> {
  await ensureOccurrences();
  const { rows } = await db().query<Item>(`${SELECT_ITEM} WHERE i.status = 'open' AND ${IS_VISIBLE}`, [user.id]);
  return rows;
}

/** Završeno u toku dana `today`, računajući i sate posle ponoći. */
export async function getDoneToday(user: User, today: Day): Promise<Item[]> {
  const { rows } = await db().query<Item>(
    `${SELECT_ITEM} CROSS JOIN settings z
     WHERE i.status = 'done' AND ${IS_VISIBLE}
       AND i.done_at >= ($2::date + $3::time) AT TIME ZONE z.timezone
     ORDER BY i.done_at DESC`,
    [user.id, today, user.dayEndsAt],
  );
  return rows;
}

/** Različiti nazivi iz sopstvenih stavki, najčešći prvi, sa podacima iz poslednjeg unosa. */
export async function getSuggestions(user: User): Promise<Suggestion[]> {
  const { rows } = await db().query<Suggestion>(
    `SELECT title, kind, "areaId", "dueTime", "endTime", "isPrivate" FROM (
       SELECT DISTINCT ON (lower(i.title)) i.title, i.kind, a.id AS "areaId", i.created_at, i.is_private AS "isPrivate",
              left(i.due_time::text, 5) AS "dueTime", left(i.end_time::text, 5) AS "endTime",
              count(*) OVER (PARTITION BY lower(i.title)) AS uses
       FROM items i
       LEFT JOIN areas a ON a.id = i.area_id AND a.archived_at IS NULL AND (a.owner_id IS NULL OR a.owner_id = $1)
       WHERE i.owner_id = $1 AND i.series_id IS NULL
       ORDER BY lower(i.title), i.created_at DESC, i.id DESC
     ) latest
     ORDER BY uses DESC, created_at DESC LIMIT 100`,
    [user.id],
  );
  return rows;
}

export const CLOSED_LIMIT = 50;

/** Poslednje završeno i otkazano. `isPrivate` null znači i privatno i zajedničko. */
export async function getClosedItems(user: User, areaId: string | null, isPrivate: boolean | null): Promise<Item[]> {
  const { rows } = await db().query<Item>(
    `${SELECT_ITEM}
     WHERE i.status <> 'open' AND ${IS_VISIBLE}
       AND ($2::bigint IS NULL OR a.id = $2::bigint) AND ($3::boolean IS NULL OR i.is_private = $3::boolean)
     ORDER BY coalesce(i.done_at, i.updated_at) DESC LIMIT ${CLOSED_LIMIT}`,
    [user.id, areaId, isPrivate],
  );
  return rows;
}
