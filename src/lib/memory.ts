import "server-only";
import type { PoolClient } from "pg";
import type { ChatModel } from "./chat-models";
import { shorten } from "./chat-memory";
import type { Day } from "./day";
import { db, transaction } from "./db";
import {
  addRule, isAskedToRemember, memoryMaterial, memoryPrompt, memorySchema, MIN_MESSAGE, readChannel, readMemoryReply,
  removeRule, type Memory, type MemoryChange, type MemoryStep,
} from "./memory-rules";
import { askMemory, type Turn } from "./rajka";
import { MAX_MEMORIES, MAX_RULES, readSettings } from "./rajka-settings";
import type { User } from "./session";
import { withoutVisuals } from "./visuals";

// Rajka uporedo sa odgovorom, u pozadini, pamti trajne stvari o korisniku. Samo iz njegovih poruka i samo u privatnim chatovima.

const MAX_REJECTED = 40;

export async function getMemories(user: User): Promise<Memory[]> {
  const { rows } = await db().query<Memory>("SELECT id, content FROM rajka_memories WHERE user_id = $1 AND state = 'active' ORDER BY id", [user.id]);
  return rows;
}

/** Šta je promenjeno posle kog odgovora u ovom chatu, samo za ovaj nalog. */
export async function getMemoryChanges(user: User, chatId: string): Promise<Map<string, MemoryChange[]>> {
  const { rows } = await db().query<MemoryChange & { messageId: string }>(
    `SELECT h.id, h.kind, h.old_text AS "oldText", h.new_text AS "newText", h.is_undone AS "isUndone", h.message_id AS "messageId"
     FROM rajka_memory_changes h JOIN chat_messages m ON m.id = h.message_id
     WHERE m.chat_id = $2 AND h.user_id = $1 ORDER BY h.id`,
    [user.id, chatId],
  );
  return Map.groupBy(rows, ({ messageId }) => messageId);
}

/** Dve promene istog naloga idu jedna za drugom. */
export const lockUser = (client: PoolClient, userId: string) => client.query("SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE", [userId]);

async function readRules(client: PoolClient, userId: string): Promise<string> {
  const { rows } = await client.query<{ data: unknown }>("SELECT data FROM rajka_settings WHERE user_id = $1", [userId]);
  return readSettings(rows[0]?.data).rules;
}

const saveRules = (client: PoolClient, userId: string, rules: string) =>
  client.query(
    `INSERT INTO rajka_settings AS r (user_id, data) VALUES ($1, jsonb_build_object('rules', $2::text))
     ON CONFLICT (user_id) DO UPDATE SET data = r.data || EXCLUDED.data, updated_at = now()`,
    [userId, rules],
  );

/** Vraća false kad u pravilima nema mesta. */
export async function appendRule(client: PoolClient, userId: string, rule: string): Promise<boolean> {
  const rules = addRule(await readRules(client, userId), rule, MAX_RULES);
  if (rules === null) return false;
  await saveRules(client, userId, rules);
  return true;
}

export const dropRule = async (client: PoolClient, userId: string, rule: string) =>
  saveRules(client, userId, removeRule(await readRules(client, userId), rule));

/** Menja stavku samo ako je i dalje onakva kakvu je model video. */
const change = async (client: PoolClient, userId: string, memory: Memory, content: string, state = "active") => {
  const { rowCount } = await client.query(
    "UPDATE rajka_memories SET content = $4, state = $5, updated_at = now() WHERE id = $2 AND user_id = $1 AND state = 'active' AND content = $3",
    [userId, memory.id, memory.content, content, state],
  );
  return rowCount === 1;
};

const insert = async (client: PoolClient, userId: string, content: string, state = "active") => {
  const { rows } = await client.query<{ id: string }>("INSERT INTO rajka_memories (user_id, content, state) VALUES ($1, $2, $3) RETURNING id", [userId, content, state]);
  return rows[0].id;
};

async function apply(client: PoolClient, userId: string, step: MemoryStep): Promise<{ kind: MemoryStep["kind"]; memoryId?: string; otherId?: string; oldText?: string; newText: string } | null> {
  switch (step.kind) {
    case "add":
      return { kind: "add", memoryId: await insert(client, userId, step.text), newText: step.text };
    case "update":
      return (await change(client, userId, step.memory, step.text))
        ? { kind: "update", memoryId: step.memory.id, oldText: step.memory.content, newText: step.text }
        : null;
    case "forget":
      return (await change(client, userId, step.memory, step.memory.content, "rejected"))
        ? { kind: "forget", memoryId: step.memory.id, newText: step.memory.content }
        : null;
    case "merge":
      if (!(await change(client, userId, step.other, step.other.content, "merged"))) return null;
      if (!(await change(client, userId, step.memory, step.text))) throw new Error("Stavka za spajanje je u međuvremenu promenjena.");
      return { kind: "merge", memoryId: step.memory.id, otherId: step.other.id, oldText: step.memory.content, newText: step.text };
    case "rule":
      // Kad nema mesta, ostaje ponuda, pa dugme objasni zašto.
      return { kind: (await appendRule(client, userId, step.text)) ? "rule" : "offer", newText: step.text };
    default:
      return { kind: step.kind, newText: step.text };
  }
}

async function save(userId: string, messageId: string, steps: MemoryStep[]): Promise<boolean> {
  return transaction(async (client) => {
    await lockUser(client, userId);
    // Odgovor je u međuvremenu mogao da bude obrisan ili zamenjen novim.
    const { rowCount } = await client.query("SELECT 1 FROM chat_messages WHERE id = $1 FOR KEY SHARE", [messageId]);
    if (rowCount !== 1) return false;
    let hasChanged = false;
    for (const step of steps) {
      const done = await apply(client, userId, step);
      if (!done) continue;
      hasChanged = true;
      await client.query(
        "INSERT INTO rajka_memory_changes (user_id, message_id, kind, memory_id, other_id, old_text, new_text) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [userId, messageId, done.kind, done.memoryId ?? null, done.otherId ?? null, done.oldText ?? "", done.newText],
      );
    }
    return hasChanged;
  });
}

/** Predlog posle jedne poruke. `channelId` je kanal na koji ona liči, kad je iz „Sve“. */
export type Remembered = { steps: MemoryStep[]; channelId: string | null };
type Channel = { id: string; name: string; purpose: string };

/** Čita poslednju korisnikovu poruku i predlaže šta da se zapamti. Odgovor joj ne treba, pa ide uporedo sa njim. Nikad ne baca grešku. */
export async function findMemories({ user, today, turns, model, channels }: { user: User; today: Day; turns: Turn[]; model: ChatModel; channels: Channel[] }): Promise<Remembered> {
  const nothing = { steps: [], channelId: null };
  const message = turns.at(-1)?.content.trim() ?? "";
  if (message.length < MIN_MESSAGE) return nothing;
  try {
    const [known, { rows: rejected }, { rows: saved }] = await Promise.all([
      getMemories(user),
      db().query<{ content: string }>("SELECT content FROM rajka_memories WHERE user_id = $1 AND state = 'rejected' ORDER BY updated_at DESC LIMIT $2", [user.id, MAX_REJECTED]),
      db().query<{ data: unknown }>("SELECT data FROM rajka_settings WHERE user_id = $1", [user.id]),
    ]);
    const { about, rules } = readSettings(saved[0]?.data);
    const context = { message, known, rejected: rejected.map(({ content }) => content), about, rules };
    const earlier = turns
      .slice(-5, -1)
      .map(({ role, content }) => `${role === "user" ? "USER" : "RAJKA"}: ${shorten(withoutVisuals(content), 400, 100)}`)
      .join("\n");
    const reply = await askMemory(model, memoryPrompt(today, known.length >= MAX_MEMORIES, channels.length > 0), memoryMaterial(context, earlier, channels), memorySchema(channels.map(({ name }) => name)));
    const channel = readChannel(reply);
    return { steps: readMemoryReply(reply, context), channelId: channels.find(({ name }) => name === channel)?.id ?? null };
  } catch (error) {
    console.error("Pamćenje:", error instanceof Error ? error.message.slice(0, 300) : error);
    if (!isAskedToRemember(message)) return nothing;
    return { steps: [{ kind: "problem", text: "Nije zapamćeno, jer model nije odgovorio kako treba. Pokušaj ponovo." }], channelId: null };
  }
}

/** Upisuje predloženo uz sačuvan odgovor. Vraća true ako ispod njega ima šta da piše. Nikad ne baca grešku. */
export async function saveMemories(user: User, messageId: string, steps: MemoryStep[]): Promise<boolean> {
  if (steps.length === 0) return false;
  return save(user.id, messageId, steps).catch((error) => {
    console.error("Pamćenje:", error);
    return false;
  });
}
