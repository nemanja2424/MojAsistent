import "server-only";
import type { PoolClient } from "pg";
import { dropOverflow, estimateTokens, keepFrom, limitFor, MEDIA_LIMITS, mediaKey, summarizeAt, summaryWords, visibleMedia } from "./chat-memory";
import type { ChatModel, ModelChoice } from "./chat-models";
import { MAX_FILES } from "./chat-files";
import type { Attachment } from "./chat-upload";
import { db, transaction } from "./db";
import type { ChatOptions } from "./rajka-settings";
import { summarize, type Turn, type TurnFile } from "./rajka";
import type { User } from "./session";
import { CHANNELS_ON } from "./settings";
import type { AnswerInfo } from "./answer-info";
import type { Source } from "./sources";
import { getHabitNames } from "./habits";
import { getItemStates, plainSql } from "./items";
import { abortJobs, closeJobs, insertJobs, type HandedOut } from "./jobs";
import { getChanges } from "./changes";
import { getMemoryChanges } from "./memory";
import type { PlannerRef, ShownRef } from "./planner-refs";
import { getReminderNames } from "./reminders";
import { previewOf, type ChatKind } from "./talk-text";
import { getTalkNames } from "./talks";
import type { Chat, ChatMemory, ChatMessage } from "./types";

// U svakom upitu je $1 nalog koji gleda. Zajednički chat svi čitaju i u njemu pišu, a menja ga samo vlasnik.
const IS_VISIBLE = `((c.owner_id = $1 OR NOT c.is_private) AND (c.kind = 'chat' OR ${CHANNELS_ON}))`;
const LIST_LIMIT = 300;

/** Inkognito chat koji niko ne koristi briše se posle ovoliko, npr. kad je pregledač samo zatvoren. */
const INCOGNITO_HOURS = 3;

async function deleteOldIncognito() {
  await db().query(
    `DELETE FROM chats WHERE is_incognito AND updated_at < now() - make_interval(hours => $1)
       AND (busy_until IS NULL OR busy_until < now())`,
    [INCOGNITO_HOURS],
  );
}

export async function getChats(user: User): Promise<Chat[]> {
  await deleteOldIncognito();
  const { rows } = await db().query<Omit<Chat, "preview"> & { lastAuthor: string | null; lastText: string | null }>(
    `SELECT c.id, c.kind, c.icon, c.purpose, c.title, c.is_private AS "isPrivate", c.is_incognito AS "isIncognito", c.owner_id AS "ownerId", o.name AS "ownerName",
            (c.pinned_at IS NOT NULL AND c.owner_id = $1) AS "isPinned",
            coalesce(c.busy_until > now(), false) AS "isAnswering", c.model, c.effort, c.think, c.options,
            ((c.updated_at AT TIME ZONE z.timezone) - $2::time::interval)::date AS day, extract(epoch FROM c.updated_at)::float8 AS "updatedAt",
            coalesce((SELECT left(m.content, 80) FROM chat_messages m WHERE m.chat_id = c.id ORDER BY m.id LIMIT 1), '') AS excerpt,
            (c.kind = 'channel' AND l.id > coalesce(r.message_id, 0) AND l.author_id IS DISTINCT FROM $1) IS TRUE AS "isUnread",
            CASE WHEN l.role = 'assistant' THEN 'Rajka' WHEN l.author_id = $1 THEN 'Ti' ELSE l.name END AS "lastAuthor", l.content AS "lastText"
     FROM chats c JOIN users o ON o.id = c.owner_id CROSS JOIN settings z
     LEFT JOIN chat_reads r ON r.chat_id = c.id AND r.user_id = $1
     LEFT JOIN LATERAL (
       SELECT m.id, m.role, m.author_id, a.name, left(m.content, 400) AS content
       FROM chat_messages m LEFT JOIN users a ON a.id = m.author_id WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1
     ) l ON true
     WHERE ${IS_VISIBLE}
     -- „Sve“ i kanali uvek ulaze u listu, bez obzira na granicu.
     ORDER BY c.kind = 'chat', "isPinned" DESC, c.updated_at DESC LIMIT ${LIST_LIMIT}`,
    [user.id, user.dayEndsAt],
  );
  return rows.map(({ lastAuthor, lastText, ...chat }) => ({ ...chat, preview: lastText === null ? "" : `${lastAuthor ?? "Obrisan nalog"}: ${previewOf(lastText) || "prilog"}` }));
}

const SEARCH_LIMIT = 30;

/** Chat u kome su nađene reči i njegova poslednja takva poruka, ili bez nje kad su reči samo u imenu. */
export type FoundChat = Pick<Chat, "id" | "title" | "excerpt" | "day"> & {
  messageId: string | null;
  /** null: poruku je napisala Rajka */
  author: string | null;
  content: string | null;
};

/** Traži po imenu chata, tekstu poruka i imenima fajlova. Inkognito chatovi se ne pretražuju. */
export async function findChats(user: User, words: string[]): Promise<FoundChat[]> {
  const hasAll = (text: string) => `NOT EXISTS (SELECT 1 FROM unnest($3::text[]) AS word WHERE strpos(${plainSql(text)}, word) = 0)`;
  const { rows } = await db().query<FoundChat>(
    `SELECT c.id, c.title, coalesce((SELECT left(f.content, 80) FROM chat_messages f WHERE f.chat_id = c.id ORDER BY f.id LIMIT 1), '') AS excerpt,
            ((c.updated_at AT TIME ZONE z.timezone) - $2::time::interval)::date AS day,
            m.id AS "messageId", m.author, m.content
     FROM chats c CROSS JOIN settings z
     LEFT JOIN LATERAL (
       SELECT t.id, CASE WHEN t.role = 'user' THEN coalesce(a.name, 'Obrisan nalog') END AS author, t.content
       FROM chat_messages t LEFT JOIN users a ON a.id = t.author_id
       WHERE t.chat_id = c.id
         AND ${hasAll("concat_ws(' ', t.content, (SELECT string_agg(f.name, ' ') FROM chat_files f WHERE f.message_id = t.id))")}
       ORDER BY t.id DESC LIMIT 1
     ) m ON true
     WHERE ${IS_VISIBLE} AND NOT c.is_incognito AND (m.id IS NOT NULL OR ${hasAll("concat_ws(' ', c.title, c.purpose)")})
     ORDER BY c.updated_at DESC LIMIT ${SEARCH_LIMIT}`,
    [user.id, user.dayEndsAt, words],
  );
  return rows;
}

export async function getMessages(user: User, chatId: string): Promise<ChatMessage[]> {
  const messages = db().query<Omit<ChatMessage, "refs" | "memory" | "changes">>(
    `SELECT m.id, m.role, m.content, m.author_id AS "authorId", a.name AS "authorName", m.is_partial AS "isPartial", m.job_group_id AS "jobGroupId", m.sources, m.info, m.created_at AS "createdAt",
            -- Posle ponovljenog posla ista podela ima još jednu poruku, pa rezultati stoje samo uz poslednju.
            CASE WHEN m.job_group_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM chat_messages n WHERE n.job_group_id = m.job_group_id AND n.id > m.id)
                 THEN coalesce((SELECT json_agg(json_build_object('id', j.id::text, 'title', j.title, 'text', j.result) ORDER BY j.id)
                                FROM jobs j WHERE j.group_id = m.job_group_id AND j.state = 'done' AND j.result <> ''), '[]')
                 ELSE '[]' END AS results,
            CASE WHEN c.owner_id = $1 THEN (SELECT json_build_object('id', t.id::text, 'name', t.title) FROM chats t WHERE t.id = m.fits_chat_id AND (t.owner_id = $1 OR NOT t.is_private)) END AS fits,
            coalesce((SELECT json_agg(json_build_object('id', f.id::text, 'name', f.name, 'kind', f.kind) ORDER BY f.id)
                      FROM chat_files f WHERE f.message_id = m.id), '[]') AS files
     FROM chat_messages m JOIN chats c ON c.id = m.chat_id LEFT JOIN users a ON a.id = m.author_id
     WHERE m.chat_id = $2 AND ${IS_VISIBLE} ORDER BY m.id`,
    [user.id, chatId],
  );
  const [{ rows }, memory, changes] = await Promise.all([messages, getMemoryChanges(user, chatId), getChanges(user, chatId)]);
  const changesOf = ({ id, role, jobGroupId }: (typeof rows)[number], index: number) => {
    // Nastavak posle poslova nema svoje pitanje, pa su izmene upisane uz njega.
    if (jobGroupId) return changes.get(id) ?? [];
    const isAnswered = rows[index + 1]?.role === "assistant";
    return (role === "assistant" ? changes.get(rows[index - 1]?.id) : isAnswered ? undefined : changes.get(id)) ?? [];
  };
  return withRefs(user, rows.map((message, index) => ({ ...message, memory: memory.get(message.id) ?? [], changes: changesOf(message, index) })));
}

/** Uz svaki odgovor stavlja nađene obaveze i navike kakve su sada, bez obrisanih i tuđih privatnih. */
async function withRefs(user: User, messages: Omit<ChatMessage, "refs">[]): Promise<ChatMessage[]> {
  const all = messages.flatMap(({ info }) => info?.planner?.refs ?? []);
  const idsOf = (wanted: PlannerRef["kind"]) => [...new Set(all.filter(({ kind }) => kind === wanted).map(({ id }) => id))];
  const [items, habits, reminders, talks] = await Promise.all([
    getItemStates(user, idsOf("task")), getHabitNames(user, idsOf("habit")), getReminderNames(user, idsOf("reminder")), getTalkNames(user, idsOf("chat")),
  ]);
  const states = new Map<string, Omit<ShownRef, keyof PlannerRef>>([
    ...items.map(({ id, title, day, status }) => [`task-${id}`, { title, day, status }] as const),
    ...habits.map(({ id, name }) => [`habit-${id}`, { title: name, day: null, status: null }] as const),
    ...reminders.map(({ id, title, day }) => [`reminder-${id}`, { title, day, status: null }] as const),
    ...talks.map(({ id, title, day }) => [`chat-${id}`, { title, day, status: null }] as const),
  ]);
  return messages.map(({ info, ...message }) => {
    if (!info?.planner) return { ...message, info, refs: [] };
    const { refs = [], ...planner } = info.planner;
    return {
      ...message,
      info: { ...info, planner },
      refs: refs.flatMap((ref) => {
        const state = states.get(`${ref.kind}-${ref.id}`);
        return state ? [{ ...ref, ...state }] : [];
      }),
    };
  });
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

/** Pitanje ne može da se postavi. Poruka je za korisnika. */
export class ChatError extends Error {}

/** Procena, jer tačan broj stiže tek uz odgovor. */
const MEDIA_TOKENS = { image: 2000, video: 16_000 };

type StoredTurn = Turn & { id: string; tokens: number };

/** Poruke posle sažetka, do poslednje koja se šalje. Slike i video se učitavaju samo kad idu modelu. */
async function readTurns(
  client: Pick<PoolClient, "query">,
  { chatId, after, until, withMedia }: { chatId: string; after: string; until: string; withMedia: boolean },
): Promise<StoredTurn[]> {
  const range = [chatId, after, until];
  const { rows: stored } = await client.query<Pick<StoredTurn, "id" | "role" | "content"> & { author: string | null; isShared: boolean }>(
    `SELECT m.id, m.role, m.content, a.name AS author, NOT c.is_private AS "isShared"
     FROM chat_messages m JOIN chats c ON c.id = m.chat_id LEFT JOIN users a ON a.id = m.author_id
     WHERE m.chat_id = $1 AND m.id > $2 AND m.id <= $3 ORDER BY m.id`,
    range,
  );
  // Gde piše više njih, Rajka mora da zna ko je šta rekao.
  const messages = stored.map(({ author, isShared, content, ...message }) => ({ ...message, content: isShared && author && content ? `${author}: ${content}` : content }));
  const { rows: files } = await client.query<Pick<TurnFile, "id" | "name" | "kind" | "text"> & { messageId: string }>(
    `SELECT f.id, f.message_id AS "messageId", f.name, f.kind, f.text
     FROM chat_files f JOIN chat_messages m ON m.id = f.message_id
     WHERE m.chat_id = $1 AND m.id > $2 AND m.id <= $3 ORDER BY f.id`,
    range,
  );
  const { rows: pages } = await client.query<{ fileId: string; number: number; text: string; hasImage: boolean }>(
    `SELECT p.file_id AS "fileId", p.number, p.text, p.image IS NOT NULL AS "hasImage"
     FROM chat_pages p WHERE p.file_id = ANY($1::bigint[]) ORDER BY p.file_id, p.number`,
    [files.filter(({ kind }) => kind === "pdf").map(({ id }) => id)],
  );
  const turns = messages.map((message) => ({
    ...message,
    files: files
      .filter(({ messageId }) => messageId === message.id)
      .map((file) => ({ ...file, pages: pages.filter(({ fileId }) => fileId === file.id) })),
  }));

  const visible = visibleMedia(turns, MEDIA_LIMITS);
  const media = withMedia ? await readMedia(client, visible) : new Map<string, Buffer>();
  return turns.map(({ files: own, ...message }) => {
    let characters = message.content.length;
    let tokens = 0;
    for (const { id, kind, text, pages: ownPages } of own) {
      characters += text?.length ?? 0;
      if (visible.has(mediaKey(id))) tokens += kind === "video" ? MEDIA_TOKENS.video : MEDIA_TOKENS.image;
      for (const page of ownPages) {
        if (visible.has(mediaKey(id, page.number))) tokens += MEDIA_TOKENS.image;
        else characters += page.text.length;
      }
    }
    return {
      ...message,
      tokens: tokens + estimateTokens(characters),
      files: own.map(({ id, name, kind, text, pages: ownPages }) => {
        const data = media.get(mediaKey(id)) ?? null;
        return {
          id, name, kind, text,
          image: kind === "image" ? data : null,
          video: kind === "video" ? data : null,
          pages: ownPages.map((page) => ({
            number: page.number, text: page.text, hasImage: page.hasImage, image: media.get(mediaKey(id, page.number)) ?? null,
          })),
        };
      }),
    };
  });
}

/** Najviše fajlova uz jedan posao: iz pitanja, i raniji koji su u zadatku navedeni po imenu. */
const MAX_JOB_FILES = 2 * MAX_FILES;

/** Fajlovi koje posao dobija uz zadatak: oni iz pitanja od koga je krenuo, i raniji iz istog razgovora čije ime piše u zadatku. */
export async function getJobFiles(chatId: string, questionId: string, task: string): Promise<TurnFile[]> {
  const { rows } = await db().query<{ id: string; messageId: string }>(
    `SELECT f.id, f.message_id AS "messageId" FROM chat_files f JOIN chat_messages m ON m.id = f.message_id
     WHERE m.chat_id = $1 AND m.id <= $2 AND (m.id = $2 OR strpos(lower($3), lower(f.name)) > 0) ORDER BY f.id DESC LIMIT ${MAX_JOB_FILES}`,
    [chatId, questionId, task],
  );
  const messageIds = [...new Set(rows.map(({ messageId }) => messageId))].reverse();
  const turns = await Promise.all(messageIds.map((id) => readTurns(db(), { chatId, after: String(BigInt(id) - 1n), until: id, withMedia: true })));
  return turns.flat().flatMap(({ files }) => files).filter(({ id }) => rows.some((row) => row.id === id));
}

async function readMedia(client: Pick<PoolClient, "query">, keys: Set<string>): Promise<Map<string, Buffer>> {
  if (keys.size === 0) return new Map();
  const { rows } = await client.query<{ key: string; data: Buffer }>(
    `SELECT f.id::text || '/0' AS key, coalesce(f.image, f.video) AS data FROM chat_files f
     WHERE f.id = ANY($2::bigint[]) AND f.id::text || '/0' = ANY($1::text[])
     UNION ALL
     SELECT p.file_id::text || '/' || p.number::text, p.image FROM chat_pages p
     WHERE p.file_id = ANY($2::bigint[]) AND p.file_id::text || '/' || p.number::text = ANY($1::text[])`,
    [[...keys], [...keys].map((key) => key.split("/")[0])],
  );
  return new Map(rows.map(({ key, data }) => [key, data]));
}

async function saveFiles(client: PoolClient, messageId: string, files: Attachment[]) {
  for (const file of files) {
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO chat_files (message_id, name, kind, image, video, text) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
      [
        messageId, file.name, file.kind,
        file.kind === "image" ? file.image : null, file.kind === "video" ? file.video : null, file.kind === "text" ? file.text : null,
      ],
    );
    for (const page of file.kind === "pdf" ? file.pages : []) {
      await client.query("INSERT INTO chat_pages (file_id, number, image, text) VALUES ($1, $2, $3, $4)", [
        rows[0].id, page.number, page.image, page.text,
      ]);
    }
  }
}

export type Question = {
  /** null počinje nov chat. */
  chatId: string | null;
  /** „retry“ traži nov odgovor na poslednje pitanje, a „edit“ ga pre toga menja. */
  mode: "send" | "retry" | "edit";
  text: string;
  /** Samo uz „send“. Izmenjeno pitanje zadržava ranije priloge. */
  files: Attachment[];
  /** Čime se odgovara; chat to pamti za sledeća pitanja. */
  choice: ModelChoice;
  /** null kad se nastavlja započet posao: tada ostaje ono što chat već pamti. */
  options: ChatOptions | null;
  /** Ovo dvoje važi samo za nov chat. */
  isPrivate: boolean;
  isIncognito: boolean;
};
export type Started = { chatId: string; questionId: string; kind: ChatKind; title: string; purpose: string; isPrivate: boolean; isIncognito: boolean; summary: string; turns: Turn[] };
type StartedRow = { id: string; kind: ChatKind; title: string; purpose: string; is_private: boolean; is_incognito: boolean; summary: string; summary_until: string };

/** Odgovori na pitanje $2 u chatu $1. Nastavci posle poslova sa nekog ranijeg pitanja nisu među njima. */
const ANSWERS = `chat_id = $1 AND id > $2
  AND NOT EXISTS (SELECT 1 FROM job_groups g WHERE g.id = chat_messages.job_group_id AND g.question_id <> $2)`;

/** Čuva pitanje i zauzima chat, da u njemu ne nastaju dva odgovora odjednom. */
export async function startAnswer(user: User, question: Question, contextLimit: number, seconds: number): Promise<Started> {
  const { started, stopped } = await saveQuestion(user, question, contextLimit, seconds);
  abortJobs(stopped);
  return started;
}

/** `stopped` su poslovi podeljeni zbog ranijeg odgovora na isto pitanje. */
const saveQuestion = (user: User, { chatId, mode, text, files, choice, options, isPrivate, isIncognito: startsIncognito }: Question, contextLimit: number, seconds: number): Promise<{ started: Started; stopped: string[] }> =>
  transaction(async (client) => {
    const { rows: chats } = chatId
      ? await client.query<StartedRow>(
          `UPDATE chats c SET busy_until = now() + make_interval(secs => $3), updated_at = now(), model = $4, effort = $5, think = $6, options = coalesce($7, c.options)
           WHERE c.id = $2 AND ${IS_VISIBLE} AND (c.busy_until IS NULL OR c.busy_until < now())
           RETURNING c.id, c.kind, c.title, c.purpose, c.is_private, c.is_incognito, c.summary, c.summary_until`,
          [user.id, chatId, seconds, choice.model, choice.effort ?? "", choice.think, options && JSON.stringify(options)],
        )
      : await client.query<StartedRow>(
          `INSERT INTO chats (owner_id, busy_until, model, effort, think, options, is_private, is_incognito)
           VALUES ($1, now() + make_interval(secs => $2), $3, $4, $5, $6, $7, $8)
           RETURNING id, kind, title, purpose, is_private, is_incognito, summary, summary_until`,
          [user.id, seconds, choice.model, choice.effort ?? "", choice.think, options && JSON.stringify(options), isPrivate || startsIncognito, startsIncognito],
        );
    if (chats.length === 0) {
      const { rowCount } = await client.query(`SELECT 1 FROM chats c WHERE c.id = $2 AND ${IS_VISIBLE}`, [user.id, chatId]);
      throw new ChatError(rowCount ? "Rajka još odgovara na prethodno pitanje." : "Ovaj chat više nije dostupan.");
    }
    const [{ id, kind, title, purpose, is_private: isStoredPrivate, is_incognito: isIncognito, summary, summary_until }] = chats;
    // Briše ga i kad posle ovoga niko više ne otvori Rajku.
    if (isIncognito) setTimeout(() => void deleteOldIncognito().catch((error) => console.error("Inkognito:", error)), (INCOGNITO_HOURS * 60 + 5) * 60_000).unref();

    let questionId: string;
    let stopped: string[] = [];
    if (mode === "send") {
      const { rows } = await client.query<{ id: string }>(
        "INSERT INTO chat_messages (chat_id, role, author_id, content) VALUES ($1, 'user', $2, $3) RETURNING id",
        [id, user.id, text],
      );
      questionId = rows[0].id;
      await saveFiles(client, questionId, files);
    } else {
      const { rows } = await client.query<{ id: string; author_id: string }>(
        "SELECT id, author_id FROM chat_messages WHERE chat_id = $1 AND role = 'user' ORDER BY id DESC LIMIT 1",
        [id],
      );
      if (rows.length === 0) throw new ChatError("U ovom chatu nema pitanja.");
      questionId = rows[0].id;
      stopped = await closeJobs(client, questionId);
      if (mode === "edit") {
        if (rows[0].author_id !== user.id) throw new ChatError("Poslednje pitanje je u međuvremenu poslao drugi nalog.");
        await client.query("UPDATE chat_messages SET content = $2 WHERE id = $1", [questionId, text]);
        await client.query(`DELETE FROM chat_messages WHERE ${ANSWERS}`, [id, questionId]);
        // Beleške kanala su možda pisane po starom pitanju, pa se ispravljeno čita ponovo.
        await client.query("UPDATE chats SET notes_until = least(notes_until, $2::bigint - 1) WHERE id = $1", [id, questionId]);
      }
    }

    const stored = await readTurns(client, { chatId: id, after: summary_until, until: questionId, withMedia: true });
    // Nastavak posle poslova može da stoji i iza pitanja na koje se odgovara ponovo, a ono mora da bude poslednje.
    const turns = dropOverflow(stored, limitFor(kind, contextLimit));
    return { started: { chatId: id, questionId, kind, title, purpose, isPrivate: isStoredPrivate, isIncognito, summary, turns }, stopped };
  });

export type FollowUp = Started & {
  /** Šta je korisnik tražio na početku. */
  request: string;
  /** Pitanje i raniji nastavci uz koje stoje već urađene izmene. */
  changedIn: string[];
};

/** Zauzima razgovor da Rajka nastavi posle završenih poslova, ili null ako u međuvremenu to više nije moguće. */
export const startFollowUp = (groupId: string, contextLimit: number, seconds: number): Promise<FollowUp | null> =>
  transaction(async (client) => {
    const { rows: groups } = await client.query<{ chat_id: string; question_id: string; owner_id: string }>(
      "SELECT chat_id, question_id, owner_id FROM job_groups WHERE id = $1 AND state = 'running' FOR UPDATE",
      [groupId],
    );
    if (groups.length === 0) return null;
    const [{ chat_id: chatId, question_id: questionId, owner_id: ownerId }] = groups;
    // Posao je u međuvremenu možda vraćen u red.
    const { rowCount: open } = await client.query("SELECT 1 FROM jobs WHERE group_id = $1 AND state IN ('waiting', 'running') LIMIT 1", [groupId]);
    if (open) return null;
    const { rows: chats } = await client.query<StartedRow>(
      `UPDATE chats c SET busy_until = now() + make_interval(secs => $3) WHERE c.id = $2 AND ${IS_VISIBLE} AND (c.busy_until IS NULL OR c.busy_until < now())
       RETURNING c.id, c.kind, c.title, c.purpose, c.is_private, c.is_incognito, c.summary, c.summary_until`,
      [ownerId, chatId, seconds],
    );
    if (chats.length === 0) return null;
    await client.query("UPDATE job_groups SET state = 'closing', alive_at = now(), attempts = attempts + 1 WHERE id = $1", [groupId]);
    const [{ kind, title, purpose, is_private: isPrivate, is_incognito: isIncognito, summary, summary_until }] = chats;
    const { rows: messages } = await client.query<{ content: string; last_id: string; changed_in: string[] }>(
      `SELECT m.content, (SELECT max(id) FROM chat_messages WHERE chat_id = $2) AS last_id,
              ARRAY(SELECT f.id::text FROM chat_messages f JOIN job_groups g ON g.id = f.job_group_id WHERE g.question_id = $1) AS changed_in
       FROM chat_messages m WHERE m.id = $1`,
      [questionId, chatId],
    );
    const [{ content: request, last_id, changed_in }] = messages;
    const stored = await readTurns(client, { chatId, after: summary_until, until: last_id, withMedia: true });
    const turns = dropOverflow(stored, limitFor(kind, contextLimit));
    return { chatId, questionId, kind, title, purpose, isPrivate, isIncognito, summary, turns, request, changedIn: [questionId, ...changed_in] };
  });

type Finished = {
  text: string;
  isPartial: boolean;
  tokens: number;
  sources: Source[];
  info: AnswerInfo | null;
  /** Poslovi podeljeni u ovom odgovoru, ako ih ima. */
  jobs?: HandedOut | null;
  /** Kad je ovo nastavak posle poslova: njihova podela i početak pisanja. */
  after?: { groupId: string; startedAt: number } | null;
};

/**
 * Oslobađa chat i čuva odgovor umesto ranijeg na isto pitanje. Bez teksta raniji odgovor ostaje.
 * Nastavak posle poslova ne menja nijedan raniji, nego ide na kraj razgovora.
 * Vraća id odgovora, ili null ako nije sačuvan, npr. jer je chat u međuvremenu obrisan.
 */
export const finishAnswer = (
  chatId: string,
  questionId: string,
  { text, isPartial, tokens, sources, info, jobs = null, after = null }: Finished,
): Promise<string | null> =>
  transaction(async (client) => {
    const { rowCount } = await client.query("UPDATE chats SET busy_until = NULL, updated_at = now() WHERE id = $1", [chatId]);
    if (!rowCount || !text) return null;
    if (!after) await client.query(`DELETE FROM chat_messages WHERE ${ANSWERS}`, [chatId, questionId]);
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO chat_messages (chat_id, role, content, is_partial, sources, info, job_group_id) VALUES ($1, 'assistant', $2, $3, $4, $5, $6) RETURNING id",
      [chatId, text, isPartial, JSON.stringify(sources), info && JSON.stringify(info), after?.groupId ?? null],
    );
    if (after) {
      await client.query("UPDATE rajka_changes SET question_id = $1 WHERE question_id = $2 AND created_at >= to_timestamp($3)", [rows[0].id, questionId, after.startedAt / 1000]);
      await client.query("UPDATE job_groups SET state = 'done' WHERE id = $1", [after.groupId]);
    }
    if (jobs) await insertJobs(client, chatId, questionId, rows[0].id, jobs);
    if (tokens > 0) await client.query("UPDATE chats SET context_tokens = $2 WHERE id = $1", [chatId, tokens]);
    return rows[0].id;
  });

/** Ispod odgovora iz „Sve“ se nudi premeštanje u kanal na koji pitanje liči. */
export async function suggestChannel(answerId: string, channelId: string) {
  await db().query("UPDATE chat_messages SET fits_chat_id = c.id FROM chats c WHERE chat_messages.id = $1 AND c.id = $2 AND c.kind = 'channel'", [answerId, channelId]);
}

/** Ime koje predlaže AI. Ne menja ono koje je u međuvremenu upisano. */
export async function setFirstTitle(chatId: string, title: string) {
  await db().query("UPDATE chats SET title = $2 WHERE id = $1 AND title = ''", [chatId, title]);
}

/** Model, internet i ostalo bira svako ko u chatu piše. Vraća false ako chat nije dostupan. */
export async function saveChoice(user: User, chatId: string, { model, effort, think }: ModelChoice, options: ChatOptions): Promise<boolean> {
  const { rowCount } = await db().query(`UPDATE chats c SET model = $3, effort = $4, think = $5, options = $6 WHERE c.id = $2 AND ${IS_VISIBLE}`, [
    user.id, chatId, model, effort ?? "", think, JSON.stringify(options),
  ]);
  return rowCount === 1;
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
 * Sažima stariji deo razgovora kad se napuni kontekst modela koji je upravo odgovorio. Poslednja pitanja ostaju od reči do reči.
 * Vraća true ako je sažetak promenjen. Ako ne uspe, pokušava se ponovo posle sledećeg odgovora.
 */
export async function summarizeIfFull(chatId: string, kind: ChatKind, model: ChatModel): Promise<boolean> {
  const limit = limitFor(kind, model.contextLimit);
  if (runningSummaries.has(chatId)) return false;
  runningSummaries.add(chatId);
  try {
    const { rows } = await db().query<{ context_tokens: number; summary: string; summary_until: string; last_id: string }>(
      `SELECT context_tokens, summary, summary_until, (SELECT max(id) FROM chat_messages WHERE chat_id = c.id) AS last_id
       FROM chats c WHERE id = $1 AND context_tokens >= $2`,
      [chatId, summarizeAt(limit)],
    );
    if (rows.length === 0) return false;
    const [{ summary, summary_until, last_id }] = rows;
    const turns = await readTurns(db(), { chatId, after: summary_until, until: last_id, withMedia: false });
    const start = keepFrom(turns, limit);
    if (start === 0) return false;
    const next = await summarize(summary, turns.slice(0, start), model, summaryWords(kind, model.contextLimit));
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

/** Manje od ovoga čeka sledeći odgovor, da se beleške ne pišu zbog svake kratke poruke. */
const NOTES_CHARACTERS = 500;
const NOTES_MESSAGES = 4;

/**
 * Dopunjava beleške kanala onim što je u njemu napisano posle prethodnih. Po njima Rajka i u „Sve“ zna šta ima u kanalu.
 * Kad se kontekst napuni, starije poruke se posle toga više ne šalju, jer su već u beleškama.
 */
export async function updateNotes(chatId: string, model: ChatModel, isForced = false): Promise<boolean> {
  if (runningSummaries.has(chatId)) return false;
  runningSummaries.add(chatId);
  try {
    const { rows } = await db().query<{ summary: string; notes_until: string; summary_until: string; context_tokens: number; last_id: string | null }>(
      `SELECT summary, notes_until, summary_until, context_tokens, (SELECT max(id) FROM chat_messages WHERE chat_id = c.id) AS last_id
       FROM chats c WHERE id = $1 AND kind = 'channel'`,
      [chatId],
    );
    if (!rows[0]?.last_id) return false;
    const [{ summary, notes_until, summary_until, context_tokens, last_id }] = rows;
    const fresh = await readTurns(db(), { chatId, after: notes_until, until: last_id, withMedia: false });
    if (fresh.length === 0) return false;
    if (!isForced && fresh.length < NOTES_MESSAGES && fresh.reduce((sum, { content }) => sum + content.length, 0) < NOTES_CHARACTERS) return false;
    const next = await summarize(summary, fresh, model, summaryWords("channel", model.contextLimit));
    const limit = limitFor("channel", model.contextLimit);
    let until = summary_until;
    let tokens: number | null = null;
    if (context_tokens >= summarizeAt(limit)) {
      const turns = await readTurns(db(), { chatId, after: summary_until, until: last_id, withMedia: false });
      const start = keepFrom(turns, limit);
      if (start > 0) {
        until = turns[start - 1].id;
        tokens = estimateTokens(next.length) + turns.slice(start).reduce((sum, turn) => sum + turn.tokens, 0);
      }
    }
    const { rowCount } = await db().query(
      `UPDATE chats SET summary = $2, notes_until = $3, summary_until = $4, context_tokens = coalesce($5, context_tokens)
       WHERE id = $1 AND summary = $6 AND notes_until = $7`,
      [chatId, next, last_id, until, tokens, summary, notes_until],
    );
    return rowCount === 1;
  } catch (error) {
    console.error("Beleške kanala:", error);
    return false;
  } finally {
    runningSummaries.delete(chatId);
  }
}
