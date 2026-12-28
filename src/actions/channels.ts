"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { MAIN_MODEL } from "@/lib/chat-models";
import { findAvailableModel } from "@/lib/chatgpt";
import { isWorking } from "@/lib/jobs";
import { runningAnswers, updateNotes } from "@/lib/chats";
import { db, transaction } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { CHANNELS_ON, getHasChannels } from "@/lib/settings";
import { MAX_PURPOSE, readIcon } from "@/lib/talk-text";
import type { ActionResult } from "@/lib/types";
import { checkName, isId } from "@/lib/validation";

const TURNED_OFF = "Kanali su isključeni u podešavanjima Rajke.";
const MISSING = "Ovaj kanal ne postoji ili ga je otvorio drugi nalog.";

const done = (result: ActionResult & { id?: string } = {}) => {
  revalidatePath("/", "layout");
  return result;
};

export type ChannelInput = { name: string; icon: string; purpose: string; isPrivate: boolean };

/** Nov kanal, izmena postojećeg, ili običan chat koji postaje kanal. Menja ga samo vlasnik. Vraća id. */
export async function saveChannel(id: string | null, input: ChannelInput): Promise<ActionResult & { id?: string }> {
  const user = await requireSession();
  if (!(await getHasChannels())) return { error: TURNED_OFF };
  const name = checkName(input?.name);
  if (name.error !== undefined) return { error: name.error };
  const purpose = typeof input.purpose === "string" ? input.purpose.trim() : "";
  if (purpose.length > MAX_PURPOSE) return { error: `Opis može imati najviše ${MAX_PURPOSE} znakova.` };
  if (id !== null && !isId(id)) return { error: MISSING };
  // Nejasan zahtev ne sme da otkrije kanal.
  const values = [user.id, name.value, readIcon(input.icon), purpose, input.isPrivate !== false];
  const { rows: same } = await db().query(
    "SELECT 1 FROM chats WHERE kind = 'channel' AND (owner_id = $1 OR NOT is_private) AND lower(title) = lower($2) AND id IS DISTINCT FROM $3",
    [user.id, name.value, id],
  );
  // Rajka kanal bira po imenu.
  if (same.length > 0) return { error: "Već postoji kanal sa tim imenom." };
  if (name.value.toLowerCase() === "sve") return { error: "„Sve“ je ime glavnog razgovora. Izaberi drugo." };
  const { rows } = id
    ? await db().query<{ id: string }>(
        `UPDATE chats SET kind = 'channel', title = $2, icon = $3, purpose = $4, is_private = $5,
                notes_until = CASE WHEN kind = 'chat' THEN summary_until ELSE notes_until END
         WHERE id = $6 AND owner_id = $1 AND kind <> 'main' AND NOT is_incognito RETURNING id`,
        [...values, id],
      )
    : await db().query<{ id: string }>("INSERT INTO chats (owner_id, kind, title, icon, purpose, is_private) VALUES ($1, 'channel', $2, $3, $4, $5) RETURNING id", values);
  if (rows.length === 0) return { error: MISSING };
  if (id) {
    await db().query(
      `INSERT INTO chat_reads (user_id, chat_id, message_id) SELECT $1, chat_id, max(id) FROM chat_messages WHERE chat_id = $2 GROUP BY chat_id ON CONFLICT DO NOTHING`,
      [user.id, id],
    );
    // Chat koji je postao kanal još nema beleške.
    refreshNotes(id);
  }
  return done({ id: rows[0].id });
}

/** Beleške se pišu u pozadini, modelom koji je izabran u kanalu: kad u njemu radi GPT, poruke ne idu NVIDIA-i. */
function refreshNotes(channelId: string) {
  after(async () => {
    const { rows } = await db().query<{ model: string }>("SELECT model FROM chats WHERE id = $1", [channelId]);
    const model = rows[0]?.model ? await findAvailableModel(rows[0].model) : MAIN_MODEL;
    if (model) await updateNotes(channelId, model, true);
  });
}

const BUSY = "Sačekaj da Rajka završi odgovor, pa pokušaj ponovo.";

/** Pitanje i odgovor iz svog razgovora prelaze na kraj kanala, sa prilozima i svime što stoji ispod odgovora. */
export async function moveToChannel(answerId: string, channelId: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(answerId) || !isId(channelId)) return { error: MISSING };
  const error = await transaction(async (client) => {
    const { rows } = await client.query<{ chat_id: string; question_id: string | null }>(
      `SELECT m.chat_id, (SELECT q.id FROM chat_messages q WHERE q.chat_id = m.chat_id AND q.id < m.id ORDER BY q.id DESC LIMIT 1) AS question_id
       FROM chat_messages m JOIN chats c ON c.id = m.chat_id
       WHERE m.id = $2 AND m.role = 'assistant' AND c.owner_id = $1 AND NOT c.is_incognito`,
      [user.id, answerId],
    );
    if (!rows[0]?.question_id || rows[0].chat_id === channelId) return "Ova poruka više ne postoji.";
    const { chat_id: sourceId, question_id: questionId } = rows[0];
    // Zaključani su oba, istim redom, da u međuvremenu ne počne odgovor koji bi obrisao premešteno.
    const { rows: chats } = await client.query<{ id: string; isBusy: boolean }>(
      `SELECT c.id, coalesce(c.busy_until > now(), false) AS "isBusy" FROM chats c
       WHERE c.id = $2 OR (c.id = $3 AND c.kind = 'channel' AND ${CHANNELS_ON} AND (c.owner_id = $1 OR NOT c.is_private)) ORDER BY c.id FOR UPDATE`,
      [user.id, sourceId, channelId],
    );
    if (chats.length !== 2) return MISSING;
    if (chats.some(({ isBusy }) => isBusy) || runningAnswers.has(sourceId) || runningAnswers.has(channelId)) return BUSY;
    if (await isWorking(client, questionId)) return "Sačekaj da se poslovi ispod ovog odgovora završe, pa ga premesti.";
    // Redosled u razgovoru je po id-u, pa premeštene poruke dobijaju nove, na kraju kanala.
    for (const oldId of [questionId, answerId]) {
      const { rows: copies } = await client.query<{ id: string }>(
        `INSERT INTO chat_messages (chat_id, role, author_id, content, is_partial, sources, info, created_at)
         SELECT $2, role, author_id, content, is_partial, sources, info, created_at FROM chat_messages WHERE id = $1 AND role = $3 RETURNING id`,
        [oldId, channelId, oldId === questionId ? "user" : "assistant"],
      );
      if (copies.length === 0) throw new Error("Pitanje i odgovor nisu jedno za drugim.");
      const newId = copies[0].id;
      await client.query("UPDATE chat_files SET message_id = $2 WHERE message_id = $1", [oldId, newId]);
      await client.query("UPDATE rajka_memory_changes SET message_id = $2 WHERE message_id = $1", [oldId, newId]);
      await client.query("UPDATE rajka_changes SET question_id = $2 WHERE question_id = $1", [oldId, newId]);
      await client.query("UPDATE chat_tasks SET question_id = $2, chat_id = $3 WHERE question_id = $1", [oldId, newId, channelId]);
      // Poslovi idu sa svojim odgovorom.
      await client.query("UPDATE job_groups SET question_id = $2, chat_id = $3 WHERE question_id = $1", [oldId, newId, channelId]);
      await client.query("UPDATE job_groups SET message_id = $2 WHERE message_id = $1", [oldId, newId]);
      await client.query("DELETE FROM chat_messages WHERE id = $1", [oldId]);
      if (oldId === answerId) await saveRead(client, user.id, channelId, newId);
    }
    await client.query("UPDATE chats SET updated_at = now() WHERE id = $1", [channelId]);
    return "";
  });
  if (error) return { error };
  refreshNotes(channelId);
  return done();
}

/** Odgovor ostaje gde jeste, a predlog se više ne prikazuje. */
export async function keepHere(answerId: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(answerId)) return { error: MISSING };
  await db().query("UPDATE chat_messages m SET fits_chat_id = NULL FROM chats c WHERE m.id = $2 AND c.id = m.chat_id AND c.owner_id = $1", [user.id, answerId]);
  return done();
}

const saveRead = (client: Pick<ReturnType<typeof db>, "query">, userId: string, chatId: string, messageId: string) =>
  client.query(
    `INSERT INTO chat_reads AS r (user_id, chat_id, message_id)
     SELECT $1, c.id, $3 FROM chats c WHERE c.id = $2 AND (c.owner_id = $1 OR NOT c.is_private)
     ON CONFLICT (user_id, chat_id) DO UPDATE SET message_id = greatest(r.message_id, EXCLUDED.message_id)`,
    [userId, chatId, messageId],
  );

/** Dokle je kanal pročitan. Strana se zbog toga ne osvežava. */
export async function markRead(chatId: string, messageId: string): Promise<void> {
  const user = await requireSession();
  if (isId(chatId) && isId(messageId)) await saveRead(db(), user.id, chatId, messageId);
}

/** Briše sve poruke iz „Sve“. Kanali, chatovi i ono što je Rajka zapamtila ostaju. */
export async function clearMain(): Promise<ActionResult> {
  const user = await requireSession();
  const error = await transaction(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `UPDATE chats SET summary = '', summary_until = 0, context_tokens = 0
       WHERE owner_id = $1 AND kind = 'main' AND (busy_until IS NULL OR busy_until < now()) RETURNING id`,
      [user.id],
    );
    if (rows.length === 0) return BUSY;
    await client.query("DELETE FROM chat_messages WHERE chat_id = $1", [rows[0].id]);
    return "";
  });
  return error ? { error } : done();
}
