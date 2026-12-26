"use server";

import { revalidatePath } from "next/cache";
import { db, transaction } from "@/lib/db";
import { appendRule, dropRule, lockUser } from "@/lib/memory";
import { MAX_MEMORIES, MAX_MEMORY } from "@/lib/rajka-settings";
import { requireSession } from "@/lib/session";
import type { ActionResult } from "@/lib/types";
import { isId } from "@/lib/validation";

const MISSING = "Ova stavka više ne postoji.";
const CHANGED = "Ovo je u međuvremenu promenjeno. Pogledaj Podešavanja > Rajka.";

const done = (): ActionResult => {
  revalidatePath("/", "layout");
  return {};
};

type Change = { kind: string; memory_id: string | null; other_id: string | null; old_text: string; new_text: string };

/** Poništava ono što piše ispod odgovora. Poništeno se pamti kao odbijeno, da ga Rajka ne upiše ponovo. */
export async function undoMemoryChange(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const error = await transaction(async (client) => {
    await lockUser(client, user.id);
    const { rows } = await client.query<Change>(
      "SELECT kind, memory_id, other_id, old_text, new_text FROM rajka_memory_changes WHERE id = $2 AND user_id = $1 AND NOT is_undone",
      [user.id, id],
    );
    if (rows.length === 0) return MISSING;
    const [{ kind, memory_id, other_id, old_text, new_text }] = rows;
    if (kind === "rule") await dropRule(client, user.id, new_text);
    const set = (content: string, from: string, to: string) =>
      client.query("UPDATE rajka_memories SET content = $3, state = $5, updated_at = now() WHERE id = $2 AND user_id = $1 AND state = $4", [user.id, memory_id, content, from, to]);
    if (kind === "add") await set(new_text, "active", "rejected");
    if (kind === "forget") await set(new_text, "rejected", "active");
    if (kind === "update" || kind === "merge") {
      const { rowCount } = await client.query(
        "UPDATE rajka_memories SET content = $3, updated_at = now() WHERE id = $2 AND user_id = $1 AND state = 'active' AND content = $4",
        [user.id, memory_id, old_text, new_text],
      );
      if (rowCount !== 1) return CHANGED;
    }
    if (kind === "update") await client.query("INSERT INTO rajka_memories (user_id, content, state) VALUES ($1, $2, 'rejected')", [user.id, new_text]);
    if (kind === "merge") await client.query("UPDATE rajka_memories SET state = 'active' WHERE id = $2 AND user_id = $1 AND state = 'merged'", [user.id, other_id]);
    await client.query("UPDATE rajka_memory_changes SET is_undone = true WHERE id = $1", [id]);
    return "";
  });
  return error ? { error } : done();
}

/** Ponuđeno pravilo ulazi u „Moja pravila“. */
export async function acceptRule(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const error = await transaction(async (client) => {
    await lockUser(client, user.id);
    const { rows } = await client.query<Change>("SELECT new_text FROM rajka_memory_changes WHERE id = $2 AND user_id = $1 AND kind = 'offer'", [user.id, id]);
    if (rows.length === 0) return MISSING;
    if (!(await appendRule(client, user.id, rows[0].new_text))) return "U „Moja pravila“ više nema mesta. Skrati ih u Podešavanjima.";
    await client.query("UPDATE rajka_memory_changes SET kind = 'rule' WHERE id = $1", [id]);
    return "";
  });
  return error ? { error } : done();
}

export async function saveMemory(id: string, input: string): Promise<ActionResult> {
  const user = await requireSession();
  const content = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  if (!content) return { error: "Upiši tekst, ili obriši stavku." };
  if (content.length > MAX_MEMORY) return { error: `Stavka može imati najviše ${MAX_MEMORY} znakova.` };
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    "UPDATE rajka_memories SET content = $3, updated_at = now() WHERE id = $2 AND user_id = $1 AND state = 'active'",
    [user.id, id, content],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Sklanja stavku ili je vraća. Sklonjena se pamti kao odbijena. */
export async function setMemoryKept(id: string, isKept: boolean): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: MISSING };
  const { rowCount } = await db().query(
    `UPDATE rajka_memories SET state = CASE WHEN $3::boolean THEN 'active' ELSE 'rejected' END, updated_at = now()
     WHERE id = $2 AND user_id = $1 AND state = CASE WHEN $3::boolean THEN 'rejected' ELSE 'active' END
       AND (NOT $3::boolean OR (SELECT count(*) FROM rajka_memories WHERE user_id = $1 AND state = 'active') < $4)`,
    [user.id, id, isKept === true, MAX_MEMORIES],
  );
  return rowCount === 1 ? done() : { error: MISSING };
}

/** Briše zauvek i ono što je odbijeno. Pravila ostaju. */
export async function deleteAllMemories(): Promise<ActionResult> {
  const user = await requireSession();
  await db().query("DELETE FROM rajka_memories WHERE user_id = $1", [user.id]);
  return done();
}
