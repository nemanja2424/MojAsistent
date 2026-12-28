import "server-only";
import type { PoolClient } from "pg";
import type { AnswerInfo } from "./answer-info";
import type { Day } from "./day";
import { db, transaction } from "./db";
import type { JobChoice, JobDetails, JobGroup, JobResult, JobStep, NewJob } from "./jobs-text";
import type { User } from "./session";
import { CHANNELS_ON } from "./settings";
import type { Source } from "./sources";

// Poslovi u bazi. Izvodi ih `job-runner.ts`, koji pokreće `src/instrumentation.ts`, a ovde je ono što zovu strane, akcije i odgovori.

/** $1 je nalog koji gleda. Poslove vidi svako ko vidi i kanal. */
const IS_VISIBLE = `((c.owner_id = $1 OR NOT c.is_private) AND ${CHANNELS_ON})`;
const MAX_GROUPS = 200;

// globalThis, jer pokretač, strane i akcije ne dele isti primerak ovog fajla.
const globalForJobs = globalThis as unknown as { runningJobs?: Map<string, AbortController>; wakeJobs?: () => void };
/** Poslovi koji upravo rade, po id-u. */
export const runningJobs = (globalForJobs.runningJobs ??= new Map());

/** Prijavljuje se pokretač, kad se server upali. */
export const setWaker = (wake: () => void) => (globalForJobs.wakeJobs = wake);
/** Ima novog posla ili se oslobodilo mesto. Bez ovoga pokretač to primeti sam, malo kasnije. */
export const wakeJobs = () => globalForJobs.wakeJobs?.();

const FINISHED_DAY = "((j.finished_at AT TIME ZONE z.timezone) - $2::time::interval)::date";
const FINISHED_TIME = "to_char(j.finished_at AT TIME ZONE z.timezone, 'HH24:MI')";

/** Poslovi iz svih kanala koje nalog vidi, bez teksta. Najnovija podela je prva. */
export async function getJobs(user: User): Promise<JobGroup[]> {
  const { rows } = await db().query<JobGroup>(
    `SELECT g.id, g.chat_id AS "chatId", g.message_id AS "messageId", g.state,
            json_agg(json_build_object('id', j.id::text, 'title', j.title, 'state', j.state, 'stepCount', jsonb_array_length(j.steps),
                                       'day', ${FINISHED_DAY}, 'time', ${FINISHED_TIME}) ORDER BY j.id) AS jobs
     FROM job_groups g JOIN chats c ON c.id = g.chat_id JOIN jobs j ON j.group_id = g.id CROSS JOIN settings z
     WHERE ${IS_VISIBLE} GROUP BY g.id ORDER BY g.id DESC LIMIT ${MAX_GROUPS}`,
    [user.id, user.dayEndsAt],
  );
  return rows;
}

export async function getJob(user: User, id: string): Promise<JobDetails | null> {
  const { rows } = await db().query<Omit<JobDetails, "model" | "totalMs"> & { info: AnswerInfo | null }>(
    `SELECT j.id, j.title, j.state, jsonb_array_length(j.steps) AS "stepCount", ${FINISHED_DAY} AS day, ${FINISHED_TIME} AS time,
            c.id AS "chatId", c.title AS "chatName", j.task, j.steps, j.result, j.sources, j.problem, j.info
     FROM jobs j JOIN job_groups g ON g.id = j.group_id JOIN chats c ON c.id = g.chat_id CROSS JOIN settings z
     WHERE j.id = $3 AND ${IS_VISIBLE}`,
    [user.id, user.dayEndsAt, id],
  );
  if (rows.length === 0) return null;
  const [{ info, ...job }] = rows;
  return { ...job, model: info?.model ?? "", totalMs: info?.totalMs ?? null };
}

/** Rezultati jedne podele, redom kojim su poslovi zadati. */
export async function getResults(groupId: string): Promise<JobResult[]> {
  const { rows } = await db().query<JobResult>("SELECT title, task, state, result, problem, sources FROM jobs WHERE group_id = $1 ORDER BY id", [groupId]);
  return rows;
}

/** Za Rajkin alat: poslovi iz jednog razgovora, najnoviji prvo. */
export async function findJobs(user: User, chatId: string): Promise<(JobResult & { day: Day | null })[]> {
  const { rows } = await db().query<JobResult & { day: Day | null }>(
    `SELECT j.title, j.task, j.state, j.result, j.problem, j.sources, ${FINISHED_DAY} AS day
     FROM jobs j JOIN job_groups g ON g.id = j.group_id JOIN chats c ON c.id = g.chat_id CROSS JOIN settings z
     WHERE g.chat_id = $3 AND ${IS_VISIBLE} ORDER BY j.id DESC LIMIT 200`,
    [user.id, user.dayEndsAt, chatId],
  );
  return rows;
}

export async function hasJobs(chatId: string): Promise<boolean> {
  const { rowCount } = await db().query("SELECT 1 FROM job_groups WHERE chat_id = $1 LIMIT 1", [chatId]);
  return rowCount === 1;
}

/** Nazivi poslova koji u razgovoru još traju ili čekaju red. */
export async function getOpenJobs(chatId: string): Promise<string[]> {
  const { rows } = await db().query<{ title: string }>(
    "SELECT j.title FROM jobs j JOIN job_groups g ON g.id = j.group_id WHERE g.chat_id = $1 AND j.state IN ('waiting', 'running') ORDER BY j.id",
    [chatId],
  );
  return rows.map(({ title }) => title);
}

const CONCLUSION_LIMIT = 45_000;
/** Dok Rajka sama piše zaključak, novo pitanje je sačeka umesto da bude odbijeno. */
export async function waitForConclusion(chatId: string) {
  const until = Date.now() + CONCLUSION_LIMIT;
  while (Date.now() < until) {
    const { rowCount } = await db().query("SELECT 1 FROM job_groups WHERE chat_id = $1 AND state = 'closing' LIMIT 1", [chatId]);
    if (!rowCount) return;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}

export type HandedOut = { list: NewJob[]; round: number; ownerId: string; choice: JobChoice };

/** Upisuje poslove u istoj transakciji u kojoj i odgovor ispod kog stoje. Kreću čim je ona gotova. */
export async function insertJobs(client: PoolClient, chatId: string, questionId: string, messageId: string, { list, round, ownerId, choice }: HandedOut) {
  const { rows } = await client.query<{ id: string }>(
    "INSERT INTO job_groups (chat_id, question_id, message_id, owner_id, state, round, choice) VALUES ($1, $2, $3, $4, 'running', $5, $6) RETURNING id",
    [chatId, questionId, messageId, ownerId, round, JSON.stringify(choice)],
  );
  for (const { title, task } of list) await client.query("INSERT INTO jobs (group_id, title, task) VALUES ($1, $2, $3)", [rows[0].id, title, task]);
}

/**
 * Na isto pitanje se odgovara ponovo, pa poslovi podeljeni zbog ranijeg odgovora staju, a ostaju u listi.
 * Izmene iz zaključka se vraćaju uz pitanje, da ih nov odgovor ne ponovi. Vraća poslove koje treba prekinuti.
 */
export async function closeJobs(client: PoolClient, questionId: string): Promise<string[]> {
  await client.query(
    `UPDATE rajka_changes SET question_id = $1
     WHERE question_id IN (SELECT m.id FROM chat_messages m JOIN job_groups g ON g.id = m.job_group_id WHERE g.question_id = $1)`,
    [questionId],
  );
  const { rows } = await client.query<{ id: string }>(
    `UPDATE jobs j SET state = 'stopped', finished_at = now() FROM job_groups g
     WHERE g.id = j.group_id AND g.question_id = $1 AND j.state IN ('waiting', 'running') RETURNING j.id`,
    [questionId],
  );
  await client.query("UPDATE job_groups SET state = 'done' WHERE question_id = $1 AND state IN ('running', 'closing')", [questionId]);
  return rows.map(({ id }) => id);
}

export const abortJobs = (ids: string[]) => ids.forEach((id) => runningJobs.get(id)?.abort());

/** Ono što je do tada urađeno ostaje. Kad su ostali iz iste podele gotovi, Rajka nastavlja bez njega. */
export async function stopJob(user: User, id: string): Promise<boolean> {
  const { rowCount } = await db().query(
    `UPDATE jobs j SET state = 'stopped', finished_at = now() FROM job_groups g JOIN chats c ON c.id = g.chat_id
     WHERE g.id = j.group_id AND ${IS_VISIBLE} AND j.id = $2 AND g.state = 'running' AND j.state IN ('waiting', 'running')`,
    [user.id, id],
  );
  if (rowCount !== 1) return false;
  abortJobs([id]);
  wakeJobs();
  return true;
}

/** Posao koji nije uspeo ili je zaustavljen ide ponovo u red, a Rajka posle njega opet piše zaključak. */
export const repeatJob = (user: User, id: string): Promise<boolean> =>
  transaction(async (client) => {
    // Red je zaključan, da zaključak ne počne baš sada.
    const { rows } = await client.query<{ groupId: string }>(
      `SELECT g.id AS "groupId" FROM jobs j JOIN job_groups g ON g.id = j.group_id JOIN chats c ON c.id = g.chat_id
       WHERE ${IS_VISIBLE} AND j.id = $2 AND j.state IN ('failed', 'stopped') AND g.state IN ('running', 'done') FOR UPDATE OF g, j`,
      [user.id, id],
    );
    if (rows.length === 0) return false;
    await client.query(
      `UPDATE jobs SET state = 'waiting', steps = '[]', result = '', sources = '[]', info = NULL, problem = '', attempts = 0,
              not_before = NULL, started_at = NULL, finished_at = NULL WHERE id = $1`,
      [id],
    );
    await client.query("UPDATE job_groups SET state = 'running', attempts = 0, not_before = NULL WHERE id = $1", [rows[0].groupId]);
    return true;
  });

/** Da li na pitanje iz ovog razgovora još rade poslovi. Tada se pitanje ne premešta. */
export async function isWorking(client: Pick<PoolClient, "query">, questionId: string): Promise<boolean> {
  const { rowCount } = await client.query("SELECT 1 FROM job_groups WHERE question_id = $1 AND state IN ('running', 'closing') LIMIT 1", [questionId]);
  return Boolean(rowCount);
}

// --- za pokretač ---

export type ClaimedJob = {
  id: string;
  title: string;
  task: string;
  attempts: number;
  chatId: string;
  /** Pitanje od koga je sve krenulo. */
  questionId: string;
  ownerId: string;
  choice: JobChoice;
  chat: { name: string; purpose: string; notes: string; isPrivate: boolean };
};

/** Uzima poslove koji čekaju dok ima mesta. Kad su kanali isključeni, čekaju da se opet uključe. */
export async function claimJobs(max: number): Promise<ClaimedJob[]> {
  const { rows } = await db().query<ClaimedJob>(
    `WITH taken AS (
       UPDATE jobs SET state = 'running', attempts = attempts + 1, alive_at = now(), started_at = now(), steps = '[]', result = '', problem = ''
       WHERE id IN (
         SELECT j.id FROM jobs j JOIN job_groups g ON g.id = j.group_id
         WHERE ${CHANNELS_ON} AND j.state = 'waiting' AND g.state = 'running' AND (j.not_before IS NULL OR j.not_before <= now())
         ORDER BY j.id LIMIT greatest(0, $1 - (SELECT count(*) FROM jobs WHERE state = 'running')) FOR UPDATE OF j SKIP LOCKED
       ) RETURNING id, title, task, attempts, group_id
     )
     SELECT t.id, t.title, t.task, t.attempts, g.chat_id AS "chatId", g.question_id AS "questionId", g.owner_id AS "ownerId", g.choice,
            json_build_object('name', c.title, 'purpose', c.purpose, 'notes', CASE WHEN c.kind = 'channel' THEN c.summary ELSE '' END, 'isPrivate', c.is_private) AS chat
     FROM taken t JOIN job_groups g ON g.id = t.group_id JOIN chats c ON c.id = g.chat_id ORDER BY t.id`,
    [max],
  );
  return rows;
}

/** Ovoliko posle poslednjeg javljanja posao se smatra izgubljenim, npr. kad je server ugašen usred njega. */
const LOST_AFTER = 90;

/** Javlja da poslovi i zaključci rade. Vraća poslove koji više ne treba da rade: zaustavljeni su ili obrisani. */
export async function keepAlive(jobIds: string[], groupIds: string[]): Promise<string[]> {
  if (groupIds.length > 0) await db().query("UPDATE job_groups SET alive_at = now() WHERE id = ANY($1::bigint[]) AND state = 'closing'", [groupIds]);
  if (jobIds.length === 0) return [];
  const { rows } = await db().query<{ id: string }>("UPDATE jobs SET alive_at = now() WHERE id = ANY($1::bigint[]) AND state = 'running' RETURNING id", [jobIds]);
  return jobIds.filter((id) => !rows.some((row) => row.id === id));
}

/** Vraća u red ono što je prekinuto gašenjem servera. Navedeni upravo rade ovde, i kad se neko vreme nisu javili, npr. jer je računar spavao. */
export async function recoverLost(jobIds: string[], groupIds: string[]) {
  const isLost = "alive_at < now() - make_interval(secs => $1) AND id <> ALL($2::bigint[])";
  await db().query(`UPDATE jobs SET state = 'waiting' WHERE state = 'running' AND ${isLost}`, [LOST_AFTER, jobIds]);
  await db().query(`UPDATE job_groups SET state = 'running' WHERE state = 'closing' AND ${isLost}`, [LOST_AFTER, groupIds]);
}

/** Vraća false kad posao više ne treba da radi. */
export async function saveProgress(id: string, steps: JobStep[], result: string): Promise<boolean> {
  const { rowCount } = await db().query("UPDATE jobs SET steps = $2, result = $3, alive_at = now() WHERE id = $1 AND state = 'running'", [id, JSON.stringify(steps), result]);
  return rowCount === 1;
}

type Finished = { state: "done" | "failed"; steps: JobStep[]; result: string; sources: Source[]; info: AnswerInfo; problem: string };
export async function finishJob(id: string, { state, steps, result, sources, info, problem }: Finished) {
  await db().query(
    "UPDATE jobs SET state = $2, steps = $3, result = $4, sources = $5, info = $6, problem = $7, finished_at = now() WHERE id = $1 AND state = 'running'",
    [id, state, JSON.stringify(steps), result, JSON.stringify(sources), JSON.stringify(info), problem],
  );
}

/** Ponovo u red, posle kratke pauze. */
export async function postponeJob(id: string, seconds: number) {
  await db().query("UPDATE jobs SET state = 'waiting', not_before = now() + make_interval(secs => $2) WHERE id = $1 AND state = 'running'", [id, seconds]);
}

/** Da li je razgovor i dalje privatan. null kad ga više nema. */
export async function isChatPrivate(chatId: string): Promise<boolean | null> {
  const { rows } = await db().query<{ is_private: boolean }>("SELECT is_private FROM chats WHERE id = $1", [chatId]);
  return rows[0]?.is_private ?? null;
}

export type ReadyGroup = { id: string; chatId: string; chatName: string; ownerId: string; round: number; attempts: number; choice: JobChoice };

/** Podele u kojima su svi poslovi završeni, a razgovor je slobodan. Kad su svi zaustavljeni, nema šta da se zaključi. */
export async function findReady(): Promise<ReadyGroup[]> {
  await db().query(
    "UPDATE job_groups g SET state = 'done' WHERE state = 'running' AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.group_id = g.id AND j.state <> 'stopped')",
  );
  const { rows } = await db().query<ReadyGroup>(
    `SELECT g.id, g.chat_id AS "chatId", c.title AS "chatName", g.owner_id AS "ownerId", g.round, g.attempts, g.choice
     FROM job_groups g JOIN chats c ON c.id = g.chat_id
     WHERE ${CHANNELS_ON} AND g.state = 'running' AND (g.not_before IS NULL OR g.not_before <= now()) AND (c.busy_until IS NULL OR c.busy_until < now())
       AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.group_id = g.id AND j.state IN ('waiting', 'running'))
     ORDER BY g.id`,
  );
  return rows;
}

/** Zaključak nije uspeo. Bez `seconds` se više ne pokušava. */
export async function releaseGroup(id: string, seconds: number | null) {
  await db().query(
    "UPDATE job_groups SET state = CASE WHEN $2::int IS NULL THEN 'done' ELSE 'running' END, not_before = now() + make_interval(secs => coalesce($2, 0)) WHERE id = $1 AND state = 'closing'",
    [id, seconds],
  );
}
