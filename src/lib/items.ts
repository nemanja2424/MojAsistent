import "server-only";
import type { Day } from "./day";
import { db } from "./db";
import type { Item, Suggestion } from "./types";

const SELECT_ITEM = `
  SELECT i.id, i.kind, i.title, i.note, i.status,
         i.area_id AS "areaId", a.name AS "areaName", i.due_date AS "dueDate",
         left(i.due_time::text, 5) AS "dueTime", left(i.end_time::text, 5) AS "endTime"
  FROM items i LEFT JOIN areas a ON a.id = i.area_id`;

export async function getOpenItems(): Promise<Item[]> {
  const { rows } = await db().query<Item>(`${SELECT_ITEM} WHERE i.status = 'open'`);
  return rows;
}

/** Završeno u toku dana `today`, računajući i sate posle ponoći. */
export async function getDoneToday(today: Day): Promise<Item[]> {
  const { rows } = await db().query<Item>(
    `${SELECT_ITEM} CROSS JOIN settings s
     WHERE i.status = 'done' AND i.done_at >= ($1::date + s.day_ends_at) AT TIME ZONE s.timezone
     ORDER BY i.done_at DESC`,
    [today],
  );
  return rows;
}

/** Različiti nazivi, najčešći prvi, sa vremenom i oblašću iz poslednjeg unosa. */
export async function getSuggestions(): Promise<Suggestion[]> {
  const { rows } = await db().query<Suggestion>(
    `SELECT title, kind, "areaId", "dueTime", "endTime" FROM (
       SELECT DISTINCT ON (lower(i.title)) i.title, i.kind, a.id AS "areaId", i.created_at,
              left(i.due_time::text, 5) AS "dueTime", left(i.end_time::text, 5) AS "endTime",
              count(*) OVER (PARTITION BY lower(i.title)) AS uses
       FROM items i LEFT JOIN areas a ON a.id = i.area_id AND a.archived_at IS NULL
       ORDER BY lower(i.title), i.created_at DESC, i.id DESC
     ) latest
     ORDER BY uses DESC, created_at DESC LIMIT 100`,
  );
  return rows;
}

export const CLOSED_LIMIT = 50;

/** Poslednje završeno i otkazano. */
export async function getClosedItems(areaId: string | null): Promise<Item[]> {
  const { rows } = await db().query<Item>(
    `${SELECT_ITEM}
     WHERE i.status <> 'open' AND ($1::bigint IS NULL OR i.area_id = $1::bigint)
     ORDER BY coalesce(i.done_at, i.updated_at) DESC LIMIT ${CLOSED_LIMIT}`,
    [areaId],
  );
  return rows;
}
