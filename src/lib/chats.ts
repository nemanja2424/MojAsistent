import "server-only";
import type { PoolClient } from "pg";
import { db } from "./db";
import type { Turn } from "./rajka";
import type { User } from "./session";
import type { Chat, ChatMessage } from "./types";

// U svakom upitu je $1 nalog koji gleda. Zajednički chat svi čitaju i u njemu pišu, a menja ga samo vlasnik.
const IS_VISIBLE = "(c.owner_id = $1 OR NOT c.is_private)";
const LIST_LIMIT = 300;

export async function getChats(user: User): Promise<Chat[]> {
  const { rows } = await db().query<Chat>(
    `SELECT c.id, c.title, c.is_private AS "isPrivate", c.owner_id AS "ownerId", o.name AS "ownerName",
            (c.pinned_at IS NOT NULL AND c.owner_id = $1) AS "isPinned",
            coalesce(c.busy_until > now(), false) AS "isAnswering",
            ((c.updated_at AT TIME ZONE z.timezone) - $2::time::interval)::date AS day,
            coalesce((SELECT left(m.content, 80) FROM chat_messages m WHERE m.chat_id = c.id ORDER BY m.id LIMIT 1), '') AS excerpt
     FROM chats c JOIN users o ON o.id = c.owner_id CROSS JOIN settings z
     WHERE ${IS_VISIBLE}
     ORDER BY "isPinned" DESC, c.updated_at DESC LIMIT ${LIST_LIMIT}`,
    [user.id, user.dayEndsAt],
  );
  return rows;
}

export async function getMessages(user: User, chatId: string): Promise<ChatMessage[]> {
  const { rows } = await db().query<ChatMessage>(
    `SELECT m.id, m.role, m.content, m.author_id AS "authorId", a.name AS "authorName", m.is_partial AS "isPartial"
     FROM chat_messages m JOIN chats c ON c.id = m.chat_id LEFT JOIN users a ON a.id = m.author_id
     WHERE m.chat_id = $2 AND ${IS_VISIBLE} ORDER BY m.id`,
    [user.id, chatId],
  );
  return rows;
}

async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Pitanje ne može da se postavi. Poruka je za korisnika. */
export class ChatError extends Error {}

/** Koliko ranijih poruka i znakova ide modelu. Duži razgovor se ne prekida, samo se početak zaboravlja. */
const HISTORY_MESSAGES = 40;
const HISTORY_CHARACTERS = 40_000;

export type Question = {
  /** null počinje nov chat. */
  chatId: string | null;
  /** „retry“ traži nov odgovor na poslednje pitanje, a „edit“ ga pre toga menja. */
  mode: "send" | "retry" | "edit";
  text: string;
};
export type Started = { chatId: string; questionId: string; title: string; turns: Turn[] };

/** Čuva pitanje i zauzima chat, da u njemu ne nastaju dva odgovora odjednom. */
export const startAnswer = (user: User, { chatId, mode, text }: Question, seconds: number): Promise<Started> =>
  transaction(async (client) => {
    const { rows: chats } = chatId
      ? await client.query<{ id: string; title: string }>(
          `UPDATE chats c SET busy_until = now() + make_interval(secs => $3), updated_at = now()
           WHERE c.id = $2 AND ${IS_VISIBLE} AND (c.busy_until IS NULL OR c.busy_until < now())
           RETURNING c.id, c.title`,
          [user.id, chatId, seconds],
        )
      : await client.query<{ id: string; title: string }>(
          "INSERT INTO chats (owner_id, busy_until) VALUES ($1, now() + make_interval(secs => $2)) RETURNING id, title",
          [user.id, seconds],
        );
    if (chats.length === 0) {
      const { rowCount } = await client.query(`SELECT 1 FROM chats c WHERE c.id = $2 AND ${IS_VISIBLE}`, [user.id, chatId]);
      throw new ChatError(rowCount ? "Rajka još odgovara na prethodno pitanje." : "Ovaj chat više nije dostupan.");
    }
    const [{ id, title }] = chats;

    let questionId: string;
    if (mode === "send") {
      const { rows } = await client.query<{ id: string }>(
        "INSERT INTO chat_messages (chat_id, role, author_id, content) VALUES ($1, 'user', $2, $3) RETURNING id",
        [id, user.id, text],
      );
      questionId = rows[0].id;
    } else {
      const { rows } = await client.query<{ id: string; author_id: string }>(
        "SELECT id, author_id FROM chat_messages WHERE chat_id = $1 AND role = 'user' ORDER BY id DESC LIMIT 1",
        [id],
      );
      if (rows.length === 0) throw new ChatError("U ovom chatu nema pitanja.");
      questionId = rows[0].id;
      if (mode === "edit") {
        if (rows[0].author_id !== user.id) throw new ChatError("Poslednje pitanje je u međuvremenu poslao drugi nalog.");
        await client.query("UPDATE chat_messages SET content = $2 WHERE id = $1", [questionId, text]);
        await client.query("DELETE FROM chat_messages WHERE chat_id = $1 AND id > $2", [id, questionId]);
      }
    }

    const { rows: recent } = await client.query<Turn>(
      "SELECT role, content FROM chat_messages WHERE chat_id = $1 AND id <= $2 ORDER BY id DESC LIMIT $3",
      [id, questionId, HISTORY_MESSAGES],
    );
    const turns: Turn[] = [];
    let size = 0;
    for (const turn of recent) {
      size += turn.content.length;
      if (turns.length > 0 && size > HISTORY_CHARACTERS) break;
      turns.unshift(turn);
    }
    // Razgovor za model počinje pitanjem.
    while (turns[0].role === "assistant") turns.shift();
    return { chatId: id, questionId, title, turns };
  });

/**
 * Oslobađa chat i čuva odgovor umesto ranijeg na isto pitanje. Bez teksta raniji odgovor ostaje.
 * Vraća id odgovora, ili null ako nije sačuvan, npr. jer je chat u međuvremenu obrisan.
 */
export const finishAnswer = (chatId: string, questionId: string, text: string, isPartial: boolean): Promise<string | null> =>
  transaction(async (client) => {
    const { rowCount } = await client.query("UPDATE chats SET busy_until = NULL, updated_at = now() WHERE id = $1", [chatId]);
    if (!rowCount || !text) return null;
    await client.query("DELETE FROM chat_messages WHERE chat_id = $1 AND id > $2", [chatId, questionId]);
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO chat_messages (chat_id, role, content, is_partial) VALUES ($1, 'assistant', $2, $3) RETURNING id",
      [chatId, text, isPartial],
    );
    return rows[0].id;
  });

/** Ime koje predlaže AI. Ne menja ono koje je u međuvremenu upisano. */
export async function setFirstTitle(chatId: string, title: string) {
  await db().query("UPDATE chats SET title = $2 WHERE id = $1 AND title = ''", [chatId, title]);
}

export async function canSeeChat(user: User, chatId: string): Promise<boolean> {
  const { rowCount } = await db().query(`SELECT 1 FROM chats c WHERE c.id = $2 AND ${IS_VISIBLE}`, [user.id, chatId]);
  return rowCount === 1;
}

// Odgovori koji upravo nastaju. globalThis, da ih ne izgubi osvežavanje koda u razvoju.
const globalForChats = globalThis as unknown as { runningAnswers?: Map<string, AbortController> };
export const runningAnswers = (globalForChats.runningAnswers ??= new Map());
