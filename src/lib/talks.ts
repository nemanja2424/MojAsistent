import "server-only";
import type { Day } from "./day";
import { db } from "./db";
import { plainSql } from "./items";
import type { User } from "./session";
import { CHANNELS_ON } from "./settings";
import type { FoundMessage, Talk } from "./talk-text";
import { withoutVisuals } from "./visuals";

// Ostali razgovori koje Rajka sme da pogleda: „Sve“, kanali i chatovi. U zajedničkom razgovoru samo zajednički, a inkognito nigde.

/** $1 je nalog, a $2 da li odgovor čitaju i drugi. */
const IS_OPEN = `(c.owner_id = $1 OR NOT c.is_private) AND NOT c.is_incognito AND (NOT $2::boolean OR NOT c.is_private) AND (c.kind = 'chat' OR ${CHANNELS_ON})`;
const MAX_TALKS = 300;
/** Dan poruke kako ga vidi korisnik: sati posle ponoći pripadaju prethodnom danu. $3 je kraj dana. */
const dayOf = (time: string) => `((${time} AT TIME ZONE z.timezone) - $3::time::interval)::date`;

export async function getTalks(user: User, isShared: boolean): Promise<Talk[]> {
  const { rows } = await db().query<Talk>(
    `SELECT c.id, c.kind, c.is_private AS "isPrivate", c.purpose, CASE WHEN c.kind = 'channel' THEN c.summary ELSE '' END AS notes,
            coalesce(nullif(c.title, ''), (SELECT left(m.content, 80) FROM chat_messages m WHERE m.chat_id = c.id AND m.content <> '' ORDER BY m.id LIMIT 1), 'Chat bez imena') AS name,
            ${dayOf("c.updated_at")} AS day
     FROM chats c CROSS JOIN settings z
     WHERE ${IS_OPEN} AND (c.kind = 'channel' OR EXISTS (SELECT 1 FROM chat_messages m WHERE m.chat_id = c.id))
     ORDER BY c.kind = 'chat', c.updated_at DESC LIMIT ${MAX_TALKS}`,
    [user.id, isShared, user.dayEndsAt],
  );
  return rows;
}

/** Kanali ovog naloga i zajednički, po imenu. Za izbor kanala na koji poruka liči. */
export async function getChannels(user: User): Promise<{ id: string; name: string; purpose: string }[]> {
  const { rows } = await db().query<{ id: string; name: string; purpose: string }>(
    "SELECT c.id, c.title AS name, c.purpose FROM chats c WHERE c.kind = 'channel' AND (c.owner_id = $1 OR NOT c.is_private) ORDER BY c.id",
    [user.id],
  );
  return rows;
}

/** Za ono što stoji ispod odgovora: chatovi kakvi su sada, bez obrisanih i tuđih privatnih. */
export async function getTalkNames(user: User, ids: string[]): Promise<{ id: string; title: string; day: Day }[]> {
  if (ids.length === 0) return [];
  const { rows } = await db().query<{ id: string; title: string; day: Day }>(
    `SELECT c.id, coalesce(nullif(c.title, ''), 'Chat bez imena') AS title, ${dayOf("c.updated_at")} AS day
     FROM chats c CROSS JOIN settings z WHERE c.id = ANY($4::bigint[]) AND ${IS_OPEN}`,
    [user.id, false, user.dayEndsAt, ids],
  );
  return rows;
}

type Period = { chatId: string | null; from: Day | null; to: Day | null };
/** Odakle se traži. Ono što model već vidi u ovom razgovoru se ne traži ponovo. */
export type TalkScope = { isShared: boolean; currentId: string; questionId: string };

const FROM_MESSAGES = `FROM chat_messages m JOIN chats c ON c.id = m.chat_id LEFT JOIN users a ON a.id = m.author_id CROSS JOIN settings z
     WHERE ${IS_OPEN} AND NOT (m.chat_id = $4 AND (m.id > c.summary_until OR m.id >= $5))
       AND ($6::bigint IS NULL OR m.chat_id = $6)
       AND ($7::date IS NULL OR ${dayOf("m.created_at")} >= $7) AND ($8::date IS NULL OR ${dayOf("m.created_at")} <= $8)`;
const MESSAGE = `m.id, m.chat_id AS "chatId", ${dayOf("m.created_at")} AS day,
            CASE WHEN m.role = 'user' THEN coalesce(a.name, 'Obrisan nalog') END AS author,
            concat_ws(' ', m.content, (SELECT '[' || string_agg(f.name, ', ') || ']' FROM chat_files f WHERE f.message_id = m.id)) AS content`;
const paramsOf = (user: User, { isShared, currentId, questionId }: TalkScope, { chatId, from, to }: Period) => [
  user.id, isShared, user.dayEndsAt, currentId, questionId, chatId, from, to,
];
const clean = (rows: FoundMessage[]) => rows.map((message) => ({ ...message, content: withoutVisuals(message.content) }));

const MAX_FOUND = 12;

/** Poruke sa svim rečima, a kad takvih nema, one sa najviše njih. */
export async function searchMessages(user: User, words: string[], scope: TalkScope, period: Period): Promise<{ found: FoundMessage[]; isWhole: boolean }> {
  const { rows } = await db().query<FoundMessage & { hits: number }>(
    `SELECT * FROM (
       SELECT found.*, (SELECT count(*)::int FROM unnest($9::text[]) AS word WHERE strpos(${plainSql("found.content")}, word) > 0) AS hits
       FROM (SELECT ${MESSAGE} ${FROM_MESSAGES}) found
     ) counted WHERE hits > 0 ORDER BY hits DESC, id DESC LIMIT ${MAX_FOUND}`,
    [...paramsOf(user, scope, period), words],
  );
  const best = rows[0]?.hits ?? 0;
  return { found: clean(rows.filter(({ hits }) => hits === best)), isWhole: best === words.length };
}

const MAX_READ = 80;

/** Najnovije poruke iz jednog razgovora, najstarija prva. */
export async function readMessages(user: User, scope: TalkScope, period: Period): Promise<FoundMessage[]> {
  const { rows } = await db().query<FoundMessage>(`SELECT ${MESSAGE} ${FROM_MESSAGES} ORDER BY m.id DESC LIMIT ${MAX_READ}`, paramsOf(user, scope, period));
  return clean(rows.reverse());
}

/** „Sve“ ovog naloga. Pravi se kad se prvi put zatraži. */
export async function getMainId(user: User): Promise<string> {
  const find = () => db().query<{ id: string }>("SELECT id FROM chats WHERE owner_id = $1 AND kind = 'main'", [user.id]);
  const { rows } = await find();
  if (rows[0]) return rows[0].id;
  // Dve kartice mogu da ga zatraže u isto vreme.
  await db().query("INSERT INTO chats (owner_id, kind, title) VALUES ($1, 'main', 'Sve') ON CONFLICT DO NOTHING", [user.id]);
  return (await find()).rows[0].id;
}

