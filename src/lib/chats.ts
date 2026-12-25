import "server-only";
import type { PoolClient } from "pg";
import { dropOverflow, estimateTokens, keepFrom, SUMMARIZE_AT } from "./chat-memory";
import type { Attachment } from "./chat-upload";
import { db } from "./db";
import { summarize, type Turn, type TurnFile } from "./rajka";
import type { User } from "./session";
import type { Chat, ChatMemory, ChatMessage } from "./types";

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
    `SELECT m.id, m.role, m.content, m.author_id AS "authorId", a.name AS "authorName", m.is_partial AS "isPartial",
            coalesce((SELECT json_agg(json_build_object('id', f.id::text, 'name', f.name, 'kind', f.kind) ORDER BY f.id)
                      FROM chat_files f WHERE f.message_id = m.id), '[]') AS files
     FROM chat_messages m JOIN chats c ON c.id = m.chat_id LEFT JOIN users a ON a.id = m.author_id
     WHERE m.chat_id = $2 AND ${IS_VISIBLE} ORDER BY m.id`,
    [user.id, chatId],
  );
  return rows;
}

export async function getMemory(user: User, chatId: string): Promise<ChatMemory | null> {
  const { rows } = await db().query<ChatMemory>(
    `SELECT c.context_tokens AS tokens, c.summary, c.summary_until AS until FROM chats c WHERE c.id = $2 AND ${IS_VISIBLE}`,
    [user.id, chatId],
  );
  return rows[0] ?? null;
}

/** JPEG priložene slike, ili null ako je nema ili nije dostupna ovom nalogu. */
export async function getImage(user: User, fileId: string): Promise<Buffer | null> {
  const { rows } = await db().query<{ image: Buffer | null }>(
    `SELECT f.image FROM chat_files f JOIN chat_messages m ON m.id = f.message_id JOIN chats c ON c.id = m.chat_id
     WHERE f.id = $2 AND ${IS_VISIBLE}`,
    [user.id, fileId],
  );
  return rows[0]?.image ?? null;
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

/** Starije slike se modelu samo pominju, da zahtev ne raste u nedogled. */
const VISIBLE_IMAGES = 4;
/** Slika od 1280 tačaka; procena, jer tačan broj stiže tek uz odgovor. */
const IMAGE_TOKENS = 1500;

type StoredTurn = Turn & { id: string; tokens: number };

/** Poruke posle sažetka, do poslednje koja se šalje. */
async function readTurns(client: Pick<PoolClient, "query">, chatId: string, after: string, until: string): Promise<StoredTurn[]> {
  const { rows: messages } = await client.query<Omit<StoredTurn, "files" | "tokens">>(
    "SELECT id, role, content FROM chat_messages WHERE chat_id = $1 AND id > $2 AND id <= $3 ORDER BY id",
    [chatId, after, until],
  );
  const { rows: files } = await client.query<TurnFile & { messageId: string }>(
    `SELECT f.message_id AS "messageId", f.name, f.kind, f.text,
            CASE WHEN row_number() OVER (PARTITION BY f.kind ORDER BY f.id DESC) <= ${VISIBLE_IMAGES} THEN f.image END AS image
     FROM chat_files f JOIN chat_messages m ON m.id = f.message_id
     WHERE m.chat_id = $1 AND m.id > $2 AND m.id <= $3 ORDER BY f.id`,
    [chatId, after, until],
  );
  return messages.map((message) => {
    const own = files.filter(({ messageId }) => messageId === message.id);
    const characters = own.reduce((sum, { text }) => sum + (text?.length ?? 0), message.content.length);
    return {
      ...message,
      files: own.map(({ name, kind, text, image }) => ({ name, kind, text, image })),
      tokens: estimateTokens(characters) + own.filter(({ image }) => image).length * IMAGE_TOKENS,
    };
  });
}

export type Question = {
  /** null počinje nov chat. */
  chatId: string | null;
  /** „retry“ traži nov odgovor na poslednje pitanje, a „edit“ ga pre toga menja. */
  mode: "send" | "retry" | "edit";
  text: string;
  /** Samo uz „send“. Izmenjeno pitanje zadržava ranije priloge. */
  files: Attachment[];
};
export type Started = { chatId: string; questionId: string; title: string; summary: string; turns: Turn[] };

/** Čuva pitanje i zauzima chat, da u njemu ne nastaju dva odgovora odjednom. */
export const startAnswer = (user: User, { chatId, mode, text, files }: Question, seconds: number): Promise<Started> =>
  transaction(async (client) => {
    const { rows: chats } = chatId
      ? await client.query<{ id: string; title: string; summary: string; summary_until: string }>(
          `UPDATE chats c SET busy_until = now() + make_interval(secs => $3), updated_at = now()
           WHERE c.id = $2 AND ${IS_VISIBLE} AND (c.busy_until IS NULL OR c.busy_until < now())
           RETURNING c.id, c.title, c.summary, c.summary_until`,
          [user.id, chatId, seconds],
        )
      : await client.query<{ id: string; title: string; summary: string; summary_until: string }>(
          "INSERT INTO chats (owner_id, busy_until) VALUES ($1, now() + make_interval(secs => $2)) RETURNING id, title, summary, summary_until",
          [user.id, seconds],
        );
    if (chats.length === 0) {
      const { rowCount } = await client.query(`SELECT 1 FROM chats c WHERE c.id = $2 AND ${IS_VISIBLE}`, [user.id, chatId]);
      throw new ChatError(rowCount ? "Rajka još odgovara na prethodno pitanje." : "Ovaj chat više nije dostupan.");
    }
    const [{ id, title, summary, summary_until }] = chats;

    let questionId: string;
    if (mode === "send") {
      const { rows } = await client.query<{ id: string }>(
        "INSERT INTO chat_messages (chat_id, role, author_id, content) VALUES ($1, 'user', $2, $3) RETURNING id",
        [id, user.id, text],
      );
      questionId = rows[0].id;
      for (const file of files) {
        await client.query("INSERT INTO chat_files (message_id, name, kind, image, text) VALUES ($1, $2, $3, $4, $5)", [
          questionId, file.name, file.kind, file.kind === "image" ? file.image : null, file.kind === "text" ? file.text : null,
        ]);
      }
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

    const turns = dropOverflow(await readTurns(client, id, summary_until, questionId));
    return { chatId: id, questionId, title, summary, turns };
  });

/**
 * Oslobađa chat i čuva odgovor umesto ranijeg na isto pitanje. Bez teksta raniji odgovor ostaje.
 * Vraća id odgovora, ili null ako nije sačuvan, npr. jer je chat u međuvremenu obrisan.
 */
export const finishAnswer = (
  chatId: string,
  questionId: string,
  { text, isPartial, tokens }: { text: string; isPartial: boolean; tokens: number },
): Promise<string | null> =>
  transaction(async (client) => {
    const { rowCount } = await client.query("UPDATE chats SET busy_until = NULL, updated_at = now() WHERE id = $1", [chatId]);
    if (!rowCount || !text) return null;
    await client.query("DELETE FROM chat_messages WHERE chat_id = $1 AND id > $2", [chatId, questionId]);
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO chat_messages (chat_id, role, content, is_partial) VALUES ($1, 'assistant', $2, $3) RETURNING id",
      [chatId, text, isPartial],
    );
    if (tokens > 0) await client.query("UPDATE chats SET context_tokens = $2 WHERE id = $1", [chatId, tokens]);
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
const globalForChats = globalThis as unknown as {
  runningAnswers?: Map<string, AbortController>;
  runningSummaries?: Set<string>;
};
export const runningAnswers = (globalForChats.runningAnswers ??= new Map());
const runningSummaries = (globalForChats.runningSummaries ??= new Set());

/**
 * Sažima stariji deo razgovora kad se kontekst napuni. Poslednja pitanja ostaju od reči do reči.
 * Vraća true ako je sažetak promenjen. Ako ne uspe, pokušava se ponovo posle sledećeg odgovora.
 */
export async function summarizeIfFull(chatId: string): Promise<boolean> {
  if (runningSummaries.has(chatId)) return false;
  runningSummaries.add(chatId);
  try {
    const { rows } = await db().query<{ context_tokens: number; summary: string; summary_until: string; last_id: string }>(
      `SELECT context_tokens, summary, summary_until, (SELECT max(id) FROM chat_messages WHERE chat_id = c.id) AS last_id
       FROM chats c WHERE id = $1 AND context_tokens >= $2`,
      [chatId, SUMMARIZE_AT],
    );
    if (rows.length === 0) return false;
    const [{ summary, summary_until, last_id }] = rows;
    const turns = await readTurns(db(), chatId, summary_until, last_id);
    const start = keepFrom(turns);
    if (start === 0) return false;
    const next = await summarize(summary, turns.slice(0, start));
    const kept = turns.slice(start).reduce((sum, turn) => sum + turn.tokens, 0);
    // Ako je vlasnik u međuvremenu ispravio sažetak, važi njegova verzija.
    const { rowCount } = await db().query(
      `UPDATE chats SET summary = $2, summary_until = $3, context_tokens = $4
       WHERE id = $1 AND summary = $5 AND summary_until = $6`,
      [chatId, next, turns[start - 1].id, estimateTokens(next.length) + kept, summary, summary_until],
    );
    return rowCount === 1;
  } catch (error) {
    console.error("Sažimanje:", error);
    return false;
  } finally {
    runningSummaries.delete(chatId);
  }
}
