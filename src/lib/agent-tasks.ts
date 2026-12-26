import "server-only";
import type { AgentState, AgentStatus, AgentTask } from "./agent-state";
import { db } from "./db";
import type { User } from "./session";

/** Chat je zauzet još ovoliko posle svakog javljanja agenta, pa se brzo oslobodi ako se server ugasi. */
export const AGENT_BUSY_SECONDS = 180;

export async function getAgentTasks(user: User, chatId: string): Promise<AgentTask[]> {
  const { rows } = await db().query<AgentTask>(
    `SELECT t.id, t.question_id AS "questionId", t.status, t.state - 'notes' - 'pages' - 'queries' AS state
     FROM chat_tasks t JOIN chats c ON c.id = t.chat_id
     WHERE t.chat_id = $2 AND (c.owner_id = $1 OR NOT c.is_private) ORDER BY t.question_id`,
    [user.id, chatId],
  );
  return rows;
}

type Saved = { id: string; status: AgentStatus; state: AgentState };

export async function readTask(questionId: string): Promise<Saved | null> {
  const { rows } = await db().query<Saved>("SELECT id, status, state FROM chat_tasks WHERE question_id = $1", [questionId]);
  return rows[0] ?? null;
}

/** Poslednji raniji posao u istom chatu, da može da se dopuni. */
export async function readPreviousTask(chatId: string, questionId: string): Promise<AgentState | null> {
  const { rows } = await db().query<{ state: AgentState }>(
    "SELECT state FROM chat_tasks WHERE chat_id = $1 AND question_id < $2 AND status NOT IN ('plan', 'running') ORDER BY question_id DESC LIMIT 1",
    [chatId, questionId],
  );
  return rows[0]?.state ?? null;
}

/** `state` je već JSON, jer se stanje menja i dok upis čeka. */
export async function saveTask(chatId: string, questionId: string, status: AgentStatus, state: string): Promise<string> {
  const { rows } = await db().query<{ id: string }>(
    `INSERT INTO chat_tasks (chat_id, question_id, status, state) VALUES ($1, $2, $3, $4)
     ON CONFLICT (question_id) DO UPDATE SET status = excluded.status, state = excluded.state, updated_at = now()
     RETURNING id`,
    [chatId, questionId, status, state],
  );
  return rows[0].id;
}

export async function deleteTask(questionId: string) {
  await db().query("DELETE FROM chat_tasks WHERE question_id = $1", [questionId]);
}

/** Javlja da agent i dalje radi. */
export async function keepBusy(chatId: string) {
  await db().query("UPDATE chats SET busy_until = now() + make_interval(secs => $2) WHERE id = $1 AND busy_until IS NOT NULL", [
    chatId, AGENT_BUSY_SECONDS,
  ]);
}
