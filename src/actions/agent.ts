"use server";

import { createItems } from "@/actions/items";
import type { AgentTodo } from "@/lib/agent-state";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import type { ActionResult } from "@/lib/types";
import { isId } from "@/lib/validation";

/** Upisuje u plan obaveze koje je agent predložio, a korisnik izabrao. Iz privatnog chata i one su privatne. */
export async function addAgentTodos(taskId: string, chosen: number[]): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(taskId) || !Array.isArray(chosen)) return { error: "Predlog više nije dostupan." };
  // Predlog se prvo označi kao dodat, da ga dva dodira ne upišu dvaput.
  const { rows } = await db().query<{ todos: AgentTodo[]; isPrivate: boolean }>(
    `UPDATE chat_tasks t SET state = jsonb_set(t.state, '{areTodosAdded}', 'true') FROM chats c
     WHERE t.id = $2 AND c.id = t.chat_id AND (c.owner_id = $1 OR NOT c.is_private) AND t.state->'areTodosAdded' = 'false'
     RETURNING t.state->'todos' AS todos, c.is_private AS "isPrivate"`,
    [user.id, taskId],
  );
  if (rows.length === 0) return { error: "Ove obaveze su već dodate." };
  const [{ todos, isPrivate }] = rows;
  const result = await createItems(
    todos
      .filter((_, index) => chosen.includes(index))
      .map(({ title, date }) => ({ kind: "task" as const, title, note: "", areaId: user.defaultAreaId, dueDate: date, dueTime: null, endTime: null, reminder: null, isPrivate })),
  );
  if (result.error) await db().query("UPDATE chat_tasks SET state = jsonb_set(state, '{areTodosAdded}', 'false') WHERE id = $1", [taskId]);
  return result;
}
