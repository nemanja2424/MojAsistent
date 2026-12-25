"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import type { ActionResult } from "@/lib/types";
import { checkName, isId, isTime } from "@/lib/validation";

const MISSING = "Ova oblast više ne postoji.";
const UNIQUE_VIOLATION = "23505";

const done = (): ActionResult => {
  revalidatePath("/", "layout");
  return {};
};

function explain(error: unknown): ActionResult {
  if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
    return { error: "Oblast sa tim nazivom već postoji. Pogledaj i arhivirane." };
  }
  throw error;
}

export async function createArea(input: string): Promise<ActionResult> {
  await requireSession();
  const name = checkName(input);
  if (name.error !== undefined) return { error: name.error };
  try {
    await db().query(
      "INSERT INTO areas (name, sort_order) VALUES ($1, (SELECT coalesce(max(sort_order), 0) + 1 FROM areas))",
      [name.value],
    );
  } catch (error) {
    return explain(error);
  }
  return done();
}

export async function renameArea(id: string, input: string): Promise<ActionResult> {
  await requireSession();
  const name = checkName(input);
  if (name.error !== undefined) return { error: name.error };
  if (!isId(id)) return { error: MISSING };
  try {
    const { rowCount } = await db().query("UPDATE areas SET name = $2 WHERE id = $1", [id, name.value]);
    if (rowCount !== 1) return { error: MISSING };
  } catch (error) {
    return explain(error);
  }
  return done();
}

/** Arhivirana oblast ostaje na postojećim stavkama, ali se ne nudi za nove. */
export async function setAreaArchived(id: string, archived: boolean): Promise<ActionResult> {
  await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    "UPDATE areas SET archived_at = CASE WHEN $2::boolean THEN now() END WHERE id = $1",
    [id, archived === true],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

export async function setDayEnd(time: string): Promise<ActionResult> {
  await requireSession();
  if (!isTime(time) || time > "08:00") return { error: "Izaberi vreme od 00:00 do 08:00." };
  await db().query("UPDATE settings SET day_ends_at = $1", [time]);
  return done();
}
