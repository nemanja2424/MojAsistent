"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import type { ActionResult, ItemStatus } from "@/lib/types";
import { isDay, isId, isTime } from "@/lib/validation";

// Izmene za više stavki odjednom. Svaki upit sam izostavlja stavke koje nalog ne sme da menja.

const MAX_IDS = 1000;
const INVALID = { error: "Izbor nije ispravan. Osveži stranicu, pa pokušaj ponovo." };

const areIds = (ids: unknown): ids is string[] =>
  Array.isArray(ids) && ids.length > 0 && ids.length <= MAX_IDS && ids.every(isId);

const finish = (rowCount: number | null): ActionResult => {
  if (!rowCount) return { error: "Izabrane stavke više ne postoje ili ne možeš da ih menjaš." };
  revalidatePath("/", "layout");
  return {};
};

export async function bulkSetStatus(ids: string[], status: ItemStatus): Promise<ActionResult> {
  const user = await requireSession();
  if (!areIds(ids) || !["open", "done", "dropped"].includes(status)) return INVALID;
  const { rowCount } = await db().query(
    `UPDATE items SET status = $3,
       done_at = CASE WHEN $3 <> 'done' THEN NULL ELSE coalesce(done_at, now()) END,
       closed_by = CASE WHEN $3 <> 'open' THEN $1::bigint END
     WHERE id = ANY ($2::bigint[]) AND (owner_id = $1 OR NOT is_private)`,
    [user.id, ids, status],
  );
  return finish(rowCount);
}

/** Podsetnik se pomera za isto toliko dana kao obaveza. Kad ona nema datum, ostaje gde jeste. */
const moveReminder = (dueDate: string) => `coalesce(i.remind_at + (${dueDate} - i.due_date) * interval '1 day', i.remind_at)`;

/** Stavlja stavke pod dan `day`, a vreme ostaje. Bez dana se uklanjaju i datum i vreme. */
export async function bulkMove(ids: string[], day: string | null): Promise<ActionResult> {
  const user = await requireSession();
  if (!areIds(ids) || (day !== null && !isDay(day))) return INVALID;
  const { rowCount } = await db().query(
    `UPDATE items i SET
       remind_at = ${moveReminder("($3::date + CASE WHEN i.due_time < $4::time THEN 1 ELSE 0 END)")},
       due_date = $3::date + CASE WHEN due_time < $4::time THEN 1 ELSE 0 END,
       due_time = CASE WHEN $3::date IS NOT NULL THEN due_time END,
       end_time = CASE WHEN $3::date IS NOT NULL THEN end_time END
     WHERE id = ANY ($2::bigint[]) AND (owner_id = $1 OR NOT is_private)`,
    [user.id, ids, day, user.dayEndsAt],
  );
  return finish(rowCount);
}

export type DateSnapshot = { id: string; dueDate: string | null; dueTime: string | null; endTime: string | null };

/** Svakoj stavci upisuje njen datum i vreme. Služi i za „Vrati“ posle `bulkMove`. */
export async function bulkSetDates(items: DateSnapshot[]): Promise<ActionResult> {
  const user = await requireSession();
  const isValid =
    Array.isArray(items) &&
    areIds(items.map((item) => item?.id)) &&
    items.every(
      ({ dueDate, dueTime, endTime }) =>
        (dueDate === null ? dueTime === null : isDay(dueDate)) &&
        (dueTime === null ? endTime === null : isTime(dueTime)) &&
        (endTime === null || isTime(endTime)),
    );
  if (!isValid) return INVALID;
  const { rowCount } = await db().query(
    `UPDATE items i SET due_date = p."dueDate", due_time = p."dueTime", end_time = p."endTime", remind_at = ${moveReminder('p."dueDate"')}
     FROM jsonb_to_recordset($2::jsonb) AS p (id bigint, "dueDate" date, "dueTime" time, "endTime" time)
     WHERE i.id = p.id AND (i.owner_id = $1 OR NOT i.is_private)`,
    [user.id, JSON.stringify(items)],
  );
  return finish(rowCount);
}

export type AreaChange = { id: string; areaId: string | null };

export async function bulkSetAreas(items: AreaChange[]): Promise<ActionResult> {
  const user = await requireSession();
  const isValid =
    Array.isArray(items) &&
    areIds(items.map((item) => item?.id)) &&
    items.every(({ areaId }) => areaId === null || isId(areaId));
  if (!isValid) return INVALID;
  const { rowCount } = await db().query(
    `UPDATE items i SET area_id = a.id
     FROM jsonb_to_recordset($2::jsonb) AS p (id bigint, "areaId" bigint)
     LEFT JOIN areas a ON a.id = p."areaId" AND (a.owner_id IS NULL OR a.owner_id = $1)
     WHERE i.id = p.id AND (i.owner_id = $1 OR NOT i.is_private)
       -- Prazan izbor ne briše tuđu privatnu oblast, jer se ona i ne vidi.
       AND NOT (p."areaId" IS NULL
                AND EXISTS (SELECT 1 FROM areas x WHERE x.id = i.area_id AND x.owner_id <> $1))`,
    [user.id, JSON.stringify(items)],
  );
  return finish(rowCount);
}

/** Samo sopstvene stavke. */
export async function bulkSetPrivate(ids: string[], isPrivate: boolean): Promise<ActionResult> {
  const user = await requireSession();
  if (!areIds(ids) || typeof isPrivate !== "boolean") return INVALID;
  const { rowCount } = await db().query(
    "UPDATE items SET is_private = $3 WHERE id = ANY ($2::bigint[]) AND owner_id = $1",
    [user.id, ids, isPrivate],
  );
  return finish(rowCount);
}

/** Samo sopstvene stavke. */
export async function bulkDelete(ids: string[]): Promise<ActionResult> {
  const user = await requireSession();
  if (!areIds(ids)) return INVALID;
  const { rowCount } = await db().query("DELETE FROM items WHERE id = ANY ($2::bigint[]) AND owner_id = $1", [
    user.id, ids,
  ]);
  return finish(rowCount);
}
