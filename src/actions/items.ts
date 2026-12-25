"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import type { ActionResult, ItemInput, ItemStatus } from "@/lib/types";
import { checkItem, isDay, isId } from "@/lib/validation";

const MISSING = "Ova stavka više ne postoji.";

/** Osvežava sve ekrane, i one na koje se vraća dugmetom za nazad. */
const done = (): ActionResult => {
  revalidatePath("/", "layout");
  return {};
};

const values = (item: ItemInput) => [
  item.kind, item.title, item.note, item.areaId, item.dueDate, item.dueTime, item.endTime,
];

export async function createItem(input: ItemInput): Promise<ActionResult> {
  await requireSession();
  const item = checkItem(input);
  if (item.error !== undefined) return { error: item.error };
  await db().query(
    `INSERT INTO items (kind, title, note, area_id, due_date, due_time, end_time)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    values(item.value),
  );
  return done();
}

export async function updateItem(id: string, input: ItemInput): Promise<ActionResult> {
  await requireSession();
  const item = checkItem(input);
  if (item.error !== undefined) return { error: item.error };
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    `UPDATE items SET kind = $1, title = $2, note = $3, area_id = $4, due_date = $5, due_time = $6, end_time = $7
     WHERE id = $8`,
    [...values(item.value), id],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

export async function setItemStatus(id: string, status: ItemStatus): Promise<ActionResult> {
  await requireSession();
  if (!isId(id) || !["open", "done", "dropped"].includes(status)) return { error: MISSING };
  const { rowCount } = await db().query(
    `UPDATE items SET status = $2,
       done_at = CASE WHEN $2 <> 'done' THEN NULL ELSE coalesce(done_at, now()) END
     WHERE id = $1`,
    [id, status],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Menja samo datum, a vreme ostaje. */
export async function moveItem(id: string, dueDate: string): Promise<ActionResult> {
  await requireSession();
  if (!isId(id)) return { error: MISSING };
  if (!isDay(dueDate)) return { error: "Datum nije ispravan." };
  const { rowCount } = await db().query("UPDATE items SET due_date = $2 WHERE id = $1", [id, dueDate]);
  return rowCount === 1 ? done() : { error: MISSING };
}

export async function deleteItem(id: string): Promise<ActionResult> {
  await requireSession();
  if (!isId(id)) return { error: MISSING };
  await db().query("DELETE FROM items WHERE id = $1", [id]);
  return done();
}
