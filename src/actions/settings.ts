"use server";

import { revalidatePath } from "next/cache";
import { findEffort } from "@/lib/chat-models";
import { findAvailableModel } from "@/lib/chatgpt";
import { db } from "@/lib/db";
import { canManageVoice, resetVoiceUsage, saveVoiceLimit } from "@/lib/google-voice";
import { wakeJobs } from "@/lib/jobs";
import { readChanges, type RajkaSettings } from "@/lib/rajka-settings";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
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

/** Za sve naloge. Ništa se ne briše: kad se opet uključe, kanali i poslovi su tamo gde su bili. */
export async function saveHasChannels(isOn: boolean): Promise<ActionResult> {
  const user = await requireSession();
  if (!user.isAdmin) return { error: "Kanale uključuje samo vlasnik aplikacije." };
  await db().query("UPDATE settings SET has_channels = $1", [isOn === true]);
  if (isOn === true) wakeJobs(); // poslovi koji su čekali
  return done();
}

export async function createArea(input: string, isPrivate: boolean): Promise<ActionResult> {
  const user = await requireSession();
  const name = checkName(input);
  if (name.error !== undefined) return { error: name.error };
  try {
    await db().query(
      `INSERT INTO areas (name, owner_id, sort_order)
       VALUES ($1, $2, (SELECT coalesce(max(sort_order), 0) + 1 FROM areas))`,
      [name.value, isPrivate === false ? null : user.id],
    );
  } catch (error) {
    return explain(error);
  }
  return done();
}

export async function renameArea(id: string, input: string): Promise<ActionResult> {
  const user = await requireSession();
  const name = checkName(input);
  if (name.error !== undefined) return { error: name.error };
  if (!isId(id)) return { error: MISSING };
  try {
    const { rowCount } = await db().query(
      "UPDATE areas SET name = $2 WHERE id = $1 AND (owner_id IS NULL OR owner_id = $3)",
      [id, name.value, user.id],
    );
    if (rowCount !== 1) return { error: MISSING };
  } catch (error) {
    return explain(error);
  }
  return done();
}

export async function shareArea(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  try {
    const { rowCount } = await db().query("UPDATE areas SET owner_id = NULL WHERE id = $1 AND owner_id = $2", [id, user.id]);
    if (rowCount !== 1) return { error: MISSING };
  } catch (error) {
    return explain(error);
  }
  return done();
}

/** Zajednička oblast postaje privatna samo dok je niko drugi ne koristi, da njegove stavke ne ostanu bez nje. */
export async function unshareArea(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  if (!user.isAdmin) return { error: "Zajedničku oblast može da povuče samo vlasnik aplikacije." };
  try {
    const { rowCount } = await db().query(
      `UPDATE areas SET owner_id = $2 WHERE id = $1 AND owner_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM items WHERE area_id = $1 AND owner_id <> $2)
         AND NOT EXISTS (SELECT 1 FROM habits WHERE area_id = $1 AND owner_id <> $2)
         AND NOT EXISTS (SELECT 1 FROM series WHERE area_id = $1 AND owner_id <> $2)`,
      [id, user.id],
    );
    if (rowCount !== 1) return { error: "Ovu oblast koristi i drugi nalog, pa ostaje zajednička." };
  } catch (error) {
    return explain(error);
  }
  return done();
}

/** Arhivirana oblast ostaje na postojećim stavkama, ali se ne nudi za nove. */
export async function setAreaArchived(id: string, archived: boolean): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    `UPDATE areas SET archived_at = CASE WHEN $2::boolean THEN now() END
     WHERE id = $1 AND (owner_id IS NULL OR owner_id = $3)`,
    [id, archived === true, user.id],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

export async function setDayEnd(time: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isTime(time) || time > "08:00") return { error: "Izaberi vreme od 00:00 do 08:00." };
  await db().query("UPDATE users SET day_ends_at = $1 WHERE id = $2", [time, user.id]);
  return done();
}

/** Menja samo ono što je poslato, pa se izmene sa dva uređaja ne poništavaju. */
export async function saveRajkaSettings(input: Partial<RajkaSettings>): Promise<ActionResult> {
  const user = await requireSession();
  const changes = readChanges(input);
  if (!changes) return { error: "Podešavanje nije sačuvano. Osveži stranu, pa pokušaj ponovo." };
  if (changes.model !== undefined) {
    const model = await findAvailableModel(changes.model);
    if (!model) return { error: "Izabrani model više nije dostupan. Izaberi drugi." };
    changes.effort = findEffort(model, changes.effort);
  }
  await db().query(
    `INSERT INTO rajka_settings AS r (user_id, data) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET data = r.data || EXCLUDED.data, updated_at = now()`,
    [user.id, JSON.stringify(changes)],
  );
  return done();
}

/** Podsetnik za jučerašnji izveštaj se do sledećeg dana više ne prikazuje, ni na drugom uređaju. */
export async function markReportSeen(): Promise<ActionResult> {
  const user = await requireSession();
  await db().query("UPDATE users SET report_seen_on = $1 WHERE id = $2", [await getToday(user), user.id]);
  return done();
}

export async function resetVoice(): Promise<ActionResult> {
  const user = await requireSession();
  if (!canManageVoice(user)) return { error: "Brojač može da resetuje samo Nemanja." };
  await resetVoiceUsage();
  return done();
}

export async function setVoiceLimit(limit: number): Promise<ActionResult> {
  const user = await requireSession();
  if (!canManageVoice(user)) return { error: "Ograničenje može da menja samo Nemanja." };
  const error = await saveVoiceLimit(limit);
  return error ? { error } : done();
}
