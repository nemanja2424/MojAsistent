import "server-only";
import type { Day } from "./day";
import { LOCAL_TIME_SQL } from "./reminder";
import { db } from "./db";
import { plainText } from "./quick-entry";
import { toConditions, type SearchFilters } from "./search";
import { isCloseTo } from "./search-match";
import { MAX_TASKS, type FoundTask, type Lookup, type OverviewRow } from "./planner-tools";
import { ensureOccurrences } from "./series";
import type { User } from "./session";
import type { Item, ItemStatus, Suggestion } from "./types";

// U svakom upitu je $1 nalog koji gleda. Tuđa privatna oblast se ne otkriva ni na zajedničkoj stavci.
const selectItem = (seesOwnArea: string) => `
  SELECT i.id, i.kind, i.title, i.note, i.status,
         a.id AS "areaId", a.name AS "areaName", i.due_date AS "dueDate",
         left(i.due_time::text, 5) AS "dueTime", left(i.end_time::text, 5) AS "endTime",
         ${LOCAL_TIME_SQL("i.remind_at")} AS "remindAt",
         i.is_private AS "isPrivate", i.owner_id AS "ownerId", o.name AS "ownerName",
         i.closed_by AS "closedById", c.name AS "closedByName",
         i.occurrence_date AS "occurrenceDate",
         CASE WHEN s.id IS NOT NULL THEN json_build_object('id', s.id::text, 'freq', s.freq, 'weekdays', s.weekdays,
           'monthDay', s.month_day, 'endsOn', s.ends_on) END AS series
  FROM items i
  JOIN users o ON o.id = i.owner_id
  LEFT JOIN series s ON s.id = i.series_id
  LEFT JOIN users c ON c.id = i.closed_by
  LEFT JOIN areas a ON a.id = i.area_id AND (a.owner_id IS NULL OR ${seesOwnArea})`;
const SELECT_ITEM = selectItem("a.owner_id = $1");
const IS_VISIBLE = "(i.owner_id = $1 OR NOT i.is_private)";

export async function getOpenItems(user: User): Promise<Item[]> {
  await ensureOccurrences();
  const { rows } = await db().query<Item>(`${SELECT_ITEM} WHERE i.status = 'open' AND ${IS_VISIBLE}`, [user.id]);
  return rows;
}

/** Otvorene i završene stavke sa datumom od `from` do `to`. */
export async function getItemsBetween(user: User, from: Day, to: Day): Promise<Item[]> {
  await ensureOccurrences();
  const { rows } = await db().query<Item>(
    `${SELECT_ITEM} WHERE i.status <> 'dropped' AND i.due_date BETWEEN $2 AND $3 AND ${IS_VISIBLE}`,
    [user.id, from, to],
  );
  return rows;
}

/** Završeno od dana `from`, a pre dana `until`. Sati posle ponoći pripadaju prethodnom danu. */
export async function getDone(user: User, from: Day, until: Day | null = null): Promise<Item[]> {
  const { rows } = await db().query<Item>(
    `${SELECT_ITEM} CROSS JOIN settings z
     WHERE i.status = 'done' AND ${IS_VISIBLE}
       AND i.done_at >= ($2::date + $3::time) AT TIME ZONE z.timezone
       AND ($4::date IS NULL OR i.done_at < ($4::date + $3::time) AT TIME ZONE z.timezone)
     ORDER BY i.done_at DESC`,
    [user.id, from, user.dayEndsAt, until],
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

/** Isto što i `plainText`: mala slova, latinica, bez kvačica. */
export const plainSql = (text: string) => `replace(replace(replace(translate(
  lower(${text}),
  'čćšžđабвгдђежзијклмнопрстћуфхцчш',
  'ccszdabvgddezzijklmnoprstcufhccs'), 'љ', 'lj'), 'њ', 'nj'), 'џ', 'dz')`;
const PLAIN_TEXT = plainSql(`concat_ws(' ', r.title, r.note, r."areaName")`);

export const SEARCH_LIMIT = 100;

// Dan pod kojim se stavka vidi: pre kraja dana još traje prethodni.
const LOGICAL_DAY = `(r."dueDate" - CASE WHEN r."dueTime"::time < $3::time THEN 1 ELSE 0 END)`;

const SEARCH_ORDER: Record<string, string> = {
  datum: `n."dueDate" NULLS LAST, n."dueTime" NULLS LAST`,
  "datum-unazad": `n."dueDate" DESC NULLS LAST, n."dueTime" DESC NULLS LAST`,
  dodato: "i.created_at DESC",
  naziv: "lower(n.title)",
};
const DEFAULT_ORDER = `CASE WHEN n.status = 'open' THEN n."dueDate" END NULLS LAST, coalesce(i.done_at, i.updated_at) DESC`;

export type FoundItem = Item & { more: number };

/** Oznake stavki čiji naziv ili oblast liče na ove reči, kad tačnog pogotka nema. */
export async function findCloseItems(user: User, words: string[]): Promise<string[]> {
  const { rows } = await db().query<{ id: string; title: string; area: string | null }>(
    `SELECT i.id, i.title, a.name AS area FROM items i
     LEFT JOIN areas a ON a.id = i.area_id AND (a.owner_id IS NULL OR a.owner_id = $1) WHERE ${IS_VISIBLE}`,
    [user.id],
  );
  return rows.filter(({ title, area }) => isCloseTo(`${title} ${area ?? ""}`, words)).map(({ id }) => id);
}

/**
 * Stavke koje u nazivu, belešci ili oblasti imaju svaku reč iz `query` i prolaze sve filtere: prvo otvorene, pa zatvorene.
 * Od otvorenih termina iste stalne obaveze vraća se samo prvi, a `more` je broj ostalih. `ids` sužava na ove stavke.
 */
export async function searchItems(
  user: User,
  query: string,
  filters: SearchFilters,
  today: Day,
  ids: string[] | null = null,
): Promise<FoundItem[]> {
  await ensureOccurrences();
  const wanted = toConditions(filters, today);
  const { rows } = await db().query<FoundItem>(
    `WITH found AS (
       SELECT r.*, CASE WHEN r.status = 'open' AND r.series IS NOT NULL THEN 's' || (r.series->>'id') ELSE r.id::text END AS key
       FROM (${SELECT_ITEM} WHERE ${IS_VISIBLE}) r
       WHERE NOT EXISTS (SELECT 1 FROM unnest($2::text[]) AS word WHERE strpos(${PLAIN_TEXT}, word) = 0)
         AND ($4::text IS NULL OR r.status = $4)
         AND ($5::text IS NULL OR r.kind = $5)
         AND ($6::bigint IS NULL OR r."areaId" = $6)
         AND (NOT $7::boolean OR r."areaId" IS NULL)
         AND ($8::boolean IS NULL OR r."isPrivate" = $8)
         AND ($9::bigint IS NULL OR r."ownerId" = $9)
         AND ($10::boolean IS NULL OR (r.series IS NOT NULL) = $10)
         AND ($11::boolean IS NULL OR (r.note <> '') = $11)
         AND (NOT $12::boolean OR r."dueDate" IS NULL)
         AND ($13::date IS NULL OR ${LOGICAL_DAY} >= $13)
         AND ($14::date IS NULL OR ${LOGICAL_DAY} <= $14)
         AND ($15::bigint[] IS NULL OR r.id = ANY ($15))
     ), numbered AS (
       SELECT found.*, row_number() OVER (PARTITION BY key ORDER BY "dueDate", id) AS place,
              (count(*) OVER (PARTITION BY key) - 1)::int AS more
       FROM found
     )
     SELECT n.* FROM numbered n JOIN items i ON i.id = n.id
     WHERE n.place = 1
     ORDER BY n.status <> 'open', ${SEARCH_ORDER[filters.redosled] ?? DEFAULT_ORDER}, n.id
     LIMIT ${SEARCH_LIMIT}`,
    [
      user.id, plainText(query).split(/\s+/).filter(Boolean), user.dayEndsAt, wanted.status, wanted.kind,
      wanted.areaId, wanted.withoutArea, wanted.isPrivate, wanted.ownerId, wanted.isRepeating, wanted.hasNote,
      wanted.withoutDate, wanted.from, wanted.to, ids,
    ],
  );
  return rows;
}

export async function getItem(user: User, id: string): Promise<Item | null> {
  const { rows } = await db().query<Item>(`${SELECT_ITEM} WHERE i.id = $2 AND ${IS_VISIBLE}`, [user.id, id]);
  return rows[0] ?? null;
}

// --- šta gleda Rajka ---

/** Naziv, dan i status, samo za stavke koje ovaj nalog sme da vidi. */
export async function getItemStates(user: User, ids: string[]): Promise<{ id: string; title: string; day: Day | null; status: ItemStatus }[]> {
  if (ids.length === 0) return [];
  const { rows } = await db().query(
    `SELECT r.id, r.title, r.status, ${LOGICAL_DAY} AS day
     FROM (SELECT i.id, i.title, i.status, i.due_date AS "dueDate", i.due_time AS "dueTime" FROM items i WHERE i.id = ANY ($2::bigint[]) AND ${IS_VISIBLE}) r`,
    [user.id, ids, user.dayEndsAt],
  );
  return rows;
}

type TaskScope = {
  from: Day | null;
  to: Day | null;
  areaIds: string[] | null;
  withoutArea: boolean;
  /** Odgovor čitaju i drugi nalozi: bez privatnih stavki i imena privatnih oblasti. */
  isShared: boolean;
};

/** $1 nalog, $2 samo zajedničko, $3 kraj dana, $4 oblasti, $5 bez oblasti */
const SCOPE = `
  (${selectItem("(a.owner_id = $1 AND NOT $2::boolean)")} WHERE ${IS_VISIBLE} AND NOT ($2::boolean AND i.is_private)) r
  JOIN items d ON d.id = r.id
  CROSS JOIN settings z
  CROSS JOIN LATERAL (SELECT ${LOGICAL_DAY} AS planned,
    ((d.done_at AT TIME ZONE z.timezone) - $3::time::interval)::date AS finished) t
  WHERE ($4::bigint[] IS NULL OR r."areaId" = ANY ($4::bigint[])) AND (NOT $5::boolean OR r."areaId" IS NULL)`;
const scopeValues = (user: User, { isShared, areaIds, withoutArea }: TaskScope) => [user.id, isShared, user.dayEndsAt, areaIds, withoutArea];

/** Od termina iste stalne obaveze vraća se samo prvi, a `total` broji sve. */
export async function findTasks(
  user: User,
  { query, date, status, from, to, ...scope }: TaskScope & Pick<Lookup, "date" | "status"> & { query: string },
): Promise<{ tasks: FoundTask[]; total: number }> {
  await ensureOccurrences();
  const { rows } = await db().query<FoundTask & { total: number }>(
    `WITH found AS (
       SELECT r.*, t.planned AS day, t.finished AS "finishedOn", d.updated_at AS changed,
              CASE WHEN r.status = 'open' AND r.series IS NOT NULL THEN 's' || (r.series->>'id') ELSE r.id::text END AS key
       FROM ${SCOPE}
         AND NOT EXISTS (SELECT 1 FROM unnest($6::text[]) AS word WHERE strpos(${PLAIN_TEXT}, word) = 0)
         AND ($7::text = 'any' OR r.status = $7)
         AND ($8::text <> 'undated' OR t.planned IS NULL)
         AND ($9::date IS NULL OR CASE $8::text WHEN 'finished' THEN t.finished ELSE t.planned END >= $9)
         AND ($10::date IS NULL OR CASE $8::text WHEN 'finished' THEN t.finished ELSE t.planned END <= $10)
     ), numbered AS (
       SELECT found.*, row_number() OVER (PARTITION BY key ORDER BY day, id) AS place,
              (count(*) OVER (PARTITION BY key) - 1)::int AS more, array_agg(id::text) OVER (PARTITION BY key) AS ids, (count(*) OVER ())::int AS total
       FROM found
     )
     SELECT * FROM numbered WHERE place = 1
     ORDER BY status <> 'open', CASE WHEN status = 'open' THEN day END NULLS LAST, coalesce("finishedOn", day) DESC NULLS LAST,
              "dueTime" NULLS LAST, changed DESC, id
     LIMIT ${MAX_TASKS}`,
    [...scopeValues(user, { ...scope, from, to }), plainText(query).split(/\s+/).filter(Boolean), status, date, from, to],
  );
  return { tasks: rows, total: rows[0]?.total ?? 0 };
}

const MAX_GROUPS = 60;

/** Završeno se broji na dan kad je završeno, a ostalo na dan za koji je planirano. */
export async function countTasks(user: User, { from, to, ...scope }: TaskScope, group: Lookup["group"], today: Day): Promise<OverviewRow[]> {
  await ensureOccurrences();
  const { rows } = await db().query<OverviewRow>(
    `SELECT CASE $6::text WHEN 'area' THEN c."areaName" WHEN 'day' THEN c.day::text
              WHEN 'week' THEN date_trunc('week', c.day::timestamp)::date::text WHEN 'month' THEN to_char(c.day, 'YYYY-MM') END AS name,
            (count(*) FILTER (WHERE c.status = 'done'))::int AS finished,
            (count(*) FILTER (WHERE c.status = 'open'))::int AS open,
            (count(*) FILTER (WHERE c.status = 'open' AND c.day < $7::date))::int AS late,
            (count(*) FILTER (WHERE c.status = 'dropped'))::int AS dropped
     FROM (SELECT r.status, r."areaName", CASE WHEN r.status = 'done' THEN t.finished ELSE t.planned END AS day FROM ${SCOPE}) c
     WHERE ($8::date IS NULL OR c.day >= $8) AND ($9::date IS NULL OR c.day <= $9)
     GROUP BY 1 ORDER BY 1 NULLS LAST LIMIT ${MAX_GROUPS}`,
    [...scopeValues(user, { ...scope, from, to }), group, today, from, to],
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
