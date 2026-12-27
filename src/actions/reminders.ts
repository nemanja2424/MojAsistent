"use server";

import { revalidatePath } from "next/cache";
import { addDays } from "@/lib/day";
import { db } from "@/lib/db";
import { dayOf, nextReminder, planReminder, timeOf } from "@/lib/reminder";
import { getReminder } from "@/lib/reminders";
import { requireSession } from "@/lib/session";
import { getNow } from "@/lib/settings";
import type { ActionResult, ReminderInput } from "@/lib/types";
import { checkReminder, isId } from "@/lib/validation";

// Samo samostalni podsetnici. Onaj uz obavezu se menja sa njom, u `items.ts`.

// Ista poruka i kad je tuđ privatan, da se ne otkrije da postoji.
const MISSING = { error: "Ovaj podsetnik više ne postoji." };

const finish = (rowCount: number | null): ActionResult => {
  if (rowCount !== 1) return MISSING;
  revalidatePath("/", "layout");
  return {};
};

export async function createReminder(input: ReminderInput): Promise<ActionResult> {
  const user = await requireSession();
  const checked = checkReminder(input);
  if (checked.error !== undefined) return { error: checked.error };
  const { title, note, isPrivate, repeat } = checked.value;
  const plan = planReminder(checked.value, await getNow());
  if ("error" in plan) return plan;
  const { rowCount } = await db().query(
    `INSERT INTO reminders (owner_id, title, note, is_private, remind_at, freq, weekdays, month_day, ends_on)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [user.id, title, note, isPrivate, plan.at, repeat?.freq, repeat?.weekdays, repeat?.monthDay, repeat?.endsOn],
  );
  return finish(rowCount);
}

/** Zajednički mogu da menjaju svi, ali samo onaj ko ga je dodao bira da li je privatan. */
export async function updateReminder(id: string, input: ReminderInput): Promise<ActionResult> {
  const user = await requireSession();
  const checked = checkReminder(input);
  if (checked.error !== undefined) return { error: checked.error };
  if (!isId(id)) return MISSING;
  const { title, note, isPrivate, repeat } = checked.value;
  const plan = planReminder(checked.value, await getNow());
  if ("error" in plan) return plan;
  const { rowCount } = await db().query(
    `UPDATE reminders SET title = $3, note = $4, is_private = CASE WHEN owner_id = $1 THEN $5::boolean ELSE is_private END,
       remind_at = $6::timestamp, sent_at = CASE WHEN remind_at = $6::timestamp THEN sent_at END,
       freq = $7, weekdays = $8, month_day = $9, ends_on = $10
     WHERE id = $2 AND item_id IS NULL AND (owner_id = $1 OR NOT is_private)`,
    [user.id, id, title, note, isPrivate, plan.at, repeat?.freq, repeat?.weekdays, repeat?.monthDay, repeat?.endsOn],
  );
  return finish(rowCount);
}

/** Izostavlja sledeći put podsetnika koji se ponavlja. */
export async function skipReminder(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return MISSING;
  const now = await getNow();
  const reminder = await getReminder(user, id, now);
  if (!reminder?.repeat) return MISSING;
  const { repeat, remindAt } = reminder;
  const next = nextReminder(repeat, addDays(dayOf(remindAt), 1), timeOf(remindAt), now);
  if (!next) return { error: "Ovo je poslednji put. Ako ti ne treba, obriši podsetnik." };
  const { rowCount } = await db().query(
    "UPDATE reminders SET remind_at = $3 WHERE id = $2 AND item_id IS NULL AND (owner_id = $1 OR NOT is_private)",
    [user.id, id, next],
  );
  return finish(rowCount);
}

/** Zauvek briše samo onaj ko ga je dodao. */
export async function deleteReminder(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return MISSING;
  const { rowCount } = await db().query("DELETE FROM reminders WHERE id = $2 AND owner_id = $1 AND item_id IS NULL", [user.id, id]);
  return finish(rowCount);
}
