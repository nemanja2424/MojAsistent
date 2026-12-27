"use server";

import { revalidatePath } from "next/cache";
import { MAX_SUMMARY } from "@/lib/chat-memory";
import { findEffort, type ModelChoice } from "@/lib/chat-models";
import { findAvailableModel } from "@/lib/chatgpt";
import { canSeeChat, runningAnswers, saveChoice } from "@/lib/chats";
import { db } from "@/lib/db";
import { DEFAULT_SETTINGS, readOptions, startOptions, type ChatOptions } from "@/lib/rajka-settings";
import { requireSession } from "@/lib/session";
import type { ActionResult } from "@/lib/types";
import { checkName, isId } from "@/lib/validation";

const MISSING = "Ovaj chat ne postoji ili ga je otvorio drugi nalog.";

const finish = (rowCount: number | null): ActionResult => {
  if (rowCount !== 1) return { error: MISSING };
  revalidatePath("/", "layout");
  return {};
};

/** Upisano ime AI više ne menja. */
export async function renameChat(id: string, input: string): Promise<ActionResult> {
  const user = await requireSession();
  const name = checkName(input);
  if (name.error !== undefined) return { error: name.error };
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query("UPDATE chats SET title = $3 WHERE id = $2 AND owner_id = $1 AND kind = 'chat'", [user.id, id, name.value]);
  return finish(rowCount);
}

export async function setChatPrivate(id: string, isPrivate: boolean): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  // Nejasan zahtev ne sme da otkrije chat.
  const { rowCount } = await db().query("UPDATE chats SET is_private = $3 WHERE id = $2 AND owner_id = $1 AND kind <> 'main'", [
    user.id, id, isPrivate !== false,
  ]);
  return finish(rowCount);
}

/** Model, razmišljanje, internet i prikazi za ovaj chat, na svim uređajima. */
export async function setChatChoice(id: string, input: ModelChoice & ChatOptions): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const model = await findAvailableModel(input?.model);
  if (!model) return { error: "Izabrani model više nije dostupan. Izaberi drugi." };
  const isSaved = await saveChoice(user, id, { model: model.id, effort: findEffort(model, input.effort), think: input.think === true }, {
    ...startOptions(DEFAULT_SETTINGS), ...readOptions(input),
  });
  return finish(isSaved ? 1 : 0);
}

export async function setChatPinned(id: string, isPinned: boolean): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    "UPDATE chats SET pinned_at = CASE WHEN $3::boolean THEN now() END WHERE id = $2 AND owner_id = $1 AND kind <> 'main'",
    [user.id, id, isPinned === true],
  );
  return finish(rowCount);
}

/** Ispravka onoga što Rajka pamti iz starijeg dela razgovora, ili beležaka kanala. */
export async function saveSummary(id: string, input: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const summary = typeof input === "string" ? input.trim() : "";
  if (!summary) return { error: "Sažetak ne može biti prazan." };
  if (summary.length > MAX_SUMMARY) return { error: "Sažetak je predugačak." };
  const { rowCount } = await db().query("UPDATE chats SET summary = $3 WHERE id = $2 AND owner_id = $1 AND summary <> ''", [
    user.id, id, summary,
  ]);
  return finish(rowCount);
}

export async function deleteChat(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query("DELETE FROM chats WHERE id = $2 AND owner_id = $1 AND kind <> 'main'", [user.id, id]);
  if (rowCount === 1) runningAnswers.get(id)?.abort();
  return finish(rowCount);
}

/** Napušten inkognito chat. Ako je u međuvremenu sačuvan, ostaje. */
export async function discardIncognito(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query("DELETE FROM chats WHERE id = $2 AND owner_id = $1 AND is_incognito", [user.id, id]);
  if (rowCount === 1) runningAnswers.get(id)?.abort();
  return {};
}

/** Inkognito chat postaje običan privatan chat. */
export async function keepIncognito(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query("UPDATE chats SET is_incognito = false, updated_at = now() WHERE id = $2 AND owner_id = $1", [user.id, id]);
  return finish(rowCount);
}

/** Prekida odgovor koji nastaje. Ono što je do tada napisano ostaje. */
export async function stopAnswer(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id) || !(await canSeeChat(user, id))) return { error: MISSING };
  runningAnswers.get(id)?.abort();
  return {};
}
