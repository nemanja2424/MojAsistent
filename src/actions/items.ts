"use server";

import { revalidatePath } from "next/cache";
import { addDays, PAST_DAYS } from "@/lib/day";
import { db } from "@/lib/db";
import { remindAt } from "@/lib/reminder";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
import type { ActionResult, ItemInput, ItemStatus } from "@/lib/types";
import { checkItem, isDay, isId, MAX_BATCH } from "@/lib/validation";

// Ista poruka i kad stavka ne postoji i kad je tuđa privatna, da se ne otkrije da postoji.
const MISSING = "Ova stavka više ne postoji.";

/** Osvežava sve ekrane, i one na koje se vraća dugmetom za nazad. */
const done = (): ActionResult => {
  revalidatePath("/", "layout");
  return {};
};

export async function createItem(input: ItemInput): Promise<ActionResult> {
  return createItems([input]);
}

/** Upisuje sve ili ništa. */
export async function createItems(inputs: ItemInput[]): Promise<ActionResult> {
  const user = await requireSession();
  if (!Array.isArray(inputs) || inputs.length === 0 || inputs.length > MAX_BATCH) {
    return { error: `Možeš da dodaš od 1 do ${MAX_BATCH} obaveza odjednom.` };
  }
  const items: ItemInput[] = [];
  for (const input of inputs) {
    const item = checkItem(input);
    if (item.error !== undefined) return { error: item.error };
    items.push(item.value);
  }
  await db().query(
    `INSERT INTO items (owner_id, kind, title, note, is_private, area_id, due_date, due_time, end_time, remind_at)
     SELECT $1, p.kind, p.title, p.note, p."isPrivate", a.id, p."dueDate", p."dueTime", p."endTime", p."remindAt"
     FROM jsonb_to_recordset($2::jsonb) AS p
       (kind text, title text, note text, "isPrivate" boolean, "areaId" bigint,
        "dueDate" date, "dueTime" time, "endTime" time, "remindAt" timestamp)
     LEFT JOIN areas a ON a.id = p."areaId" AND (a.owner_id IS NULL OR a.owner_id = $1)`,
    [user.id, JSON.stringify(items.map((item) => ({ ...item, remindAt: remindAt(item.reminder, item) })))],
  );
  return done();
}

/** Zajedničku stavku mogu da menjaju svi, ali samo vlasnik bira da li je privatna. */
export async function updateItem(id: string, input: ItemInput): Promise<ActionResult> {
  const user = await requireSession();
  const checked = checkItem(input);
  if (checked.error !== undefined) return { error: checked.error };
  if (!isId(id)) return { error: MISSING };
  const item = checked.value;
  const { rowCount } = await db().query(
    `UPDATE items i SET
       kind = $3, title = $4, note = $5, due_date = $6, due_time = $7, end_time = $8, remind_at = $11,
       is_private = CASE WHEN i.owner_id = $1 THEN $9::boolean ELSE i.is_private END,
       area_id = CASE
         -- Tuđa privatna oblast se ne vidi, pa prazan izbor ne sme da je obriše.
         WHEN $10::bigint IS NULL AND EXISTS (SELECT 1 FROM areas x WHERE x.id = i.area_id AND x.owner_id <> $1)
           THEN i.area_id
         ELSE (SELECT a.id FROM areas a WHERE a.id = $10::bigint AND (a.owner_id IS NULL OR a.owner_id = $1))
       END
     WHERE i.id = $2 AND (i.owner_id = $1 OR NOT i.is_private)`,
    [
      user.id, id, item.kind, item.title, item.note, item.dueDate, item.dueTime, item.endTime, item.isPrivate, item.areaId,
      remindAt(item.reminder, item),
    ],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

export async function setItemStatus(id: string, status: ItemStatus): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id) || !["open", "done", "dropped"].includes(status)) return { error: MISSING };
  const { rowCount } = await db().query(
    `UPDATE items SET status = $3,
       done_at = CASE WHEN $3 <> 'done' THEN NULL ELSE coalesce(done_at, now()) END,
       closed_by = CASE WHEN $3 <> 'open' THEN $1::bigint END
     WHERE id = $2 AND (owner_id = $1 OR NOT is_private)`,
    [user.id, id, status],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Naknadno: upisuje da je stavka završena jednog od prethodnih dana. */
export async function setItemDoneOn(id: string, day: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const today = await getToday(user);
  if (!isDay(day) || day >= today || day < addDays(today, -PAST_DAYS)) return { error: "Ovaj dan ne može da se menja." };
  // Podne sigurno pripada tom danu, kad god da se dan završava.
  const { rowCount } = await db().query(
    `UPDATE items SET status = 'done', closed_by = $1,
       done_at = ($3::date + time '12:00') AT TIME ZONE (SELECT timezone FROM settings)
     WHERE id = $2 AND (owner_id = $1 OR NOT is_private)`,
    [user.id, id, day],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Menja samo datum, a vreme ostaje. Podsetnik se pomera za isto toliko dana. */
export async function moveItem(id: string, dueDate: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  if (!isDay(dueDate)) return { error: "Datum nije ispravan." };
  const { rowCount } = await db().query(
    `UPDATE items SET due_date = $3::date, remind_at = coalesce(remind_at + ($3::date - due_date) * interval '1 day', remind_at)
     WHERE id = $2 AND (owner_id = $1 OR NOT is_private)`,
    [user.id, id, dueDate],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Zauvek briše samo onaj ko je stavku dodao. */
export async function deleteItem(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query("DELETE FROM items WHERE id = $2 AND owner_id = $1", [user.id, id]);
  return rowCount === 1 ? done() : { error: MISSING };
}
