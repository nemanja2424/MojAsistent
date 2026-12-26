import "server-only";
import type { PoolClient } from "pg";
import {
  CHANGE_LABELS, describeAdded, describeEdited, editTask, type Change, type ChangeKind, type ChangeNote, type ChangeState, type TaskRow,
} from "./change-tools";
import { formatShortDay, logicalDay, type Day } from "./day";
import { db, transaction } from "./db";
import type { PlannerRef } from "./planner-refs";
import { ensureOccurrences } from "./series";
import type { User } from "./session";

// Rajkine izmene obaveza i navika. Prava su ista kao kad se menja rukom: tuđe privatno se ne vidi i ne menja, a navike su lične.
// Svaka izmena se upisuje zajedno sa onim što je pisalo pre nje, pa može da se poništi.

/** Izmena ne može da se uradi. Poruka je na engleskom i ide modelu, a `forUser` ispod dugmeta „Potvrdi“. */
export class ChangeError extends Error {
  constructor(message: string, readonly forUser: string) {
    super(message);
  }
}
const GONE = "Ova stavka više ne postoji.";
const CHANGED = "Ovo je u međuvremenu promenjeno. Otvori ga i pogledaj.";

type State = Record<string, unknown>;
type Outcome = { kind: ChangeKind; title: string; details: string; itemId?: string; seriesId?: string; habitId?: string; before: State; after: State };
/** `expected` je ono što mora i dalje da piše, a `isDry` samo računa šta bi se promenilo. */
type Options = { today: Day; expected?: State; isDry?: boolean };

const pick = (row: State, keys: string[]): State => Object.fromEntries(keys.map((key) => [key, row[key]]));
const ITEM_KEYS = ["kind", "title", "note", "is_private", "area_id", "due_date", "due_time", "end_time", "status"];

/** Upisuje samo zadata polja, i samo ako ostala pišu kako se očekuje. Vraća nov red, ili null. */
async function setItem(client: PoolClient, user: User, id: string, expected: State, next: State): Promise<State | null> {
  const { rows } = await client.query<{ row: State }>(
    `UPDATE items i SET (title, note, area_id, due_date, due_time, end_time, status, done_at, closed_by) =
       (SELECT r.title, r.note, r.area_id, r.due_date, r.due_time, r.end_time, r.status, r.done_at, r.closed_by
        FROM jsonb_populate_record(i, $4::jsonb) r)
     WHERE i.id = $2 AND (i.owner_id = $1 OR NOT i.is_private) AND to_jsonb(i) @> $3::jsonb
     RETURNING to_jsonb(i) AS row`,
    [user.id, id, JSON.stringify(expected), JSON.stringify(next)],
  );
  return rows[0]?.row ?? null;
}

async function addTask(client: PoolClient, user: User, change: Extract<Change, { tool: "add_task" }>, { today, isDry }: Options): Promise<Outcome> {
  const { item, repeat } = change;
  const outcome = { kind: "add" as const, title: item.title, details: describeAdded(change, today, user.dayEndsAt), before: {}, after: {} };
  if (isDry) return outcome;
  const { kind, title, note, isPrivate, areaId, dueDate, dueTime, endTime } = item;
  if (!repeat) {
    const { rows } = await client.query<{ id: string; row: State }>(
      `INSERT INTO items AS i (owner_id, kind, title, note, is_private, area_id, due_date, due_time, end_time)
       VALUES ($1, $2, $3, $4, $5, (SELECT a.id FROM areas a WHERE a.id = $6 AND (a.owner_id IS NULL OR a.owner_id = $1)), $7, $8, $9)
       RETURNING i.id, to_jsonb(i) AS row`,
      [user.id, kind, title, note, isPrivate, areaId, dueDate, dueTime, endTime],
    );
    return { ...outcome, itemId: rows[0].id, after: pick(rows[0].row, ITEM_KEYS) };
  }
  const { freq, weekdays, monthDay, endsOn } = repeat;
  // Termine posle ovoga pravi `ensureOccurrences`, kao i za rukom dodatu stalnu obavezu.
  const { rows } = await client.query<{ id: string; row: State }>(
    `INSERT INTO series AS s (owner_id, kind, title, note, is_private, area_id, "time", end_time, freq, weekdays, month_day, starts_on, ends_on, generated_until)
     VALUES ($1, $2, $3, $4, $5, (SELECT a.id FROM areas a WHERE a.id = $6 AND (a.owner_id IS NULL OR a.owner_id = $1)),
             $7, $8, $9, $10, $11, $12::date, $13, $12::date - 1)
     RETURNING s.id, to_jsonb(s) - 'generated_until' AS row`,
    [user.id, kind, title, note, isPrivate, areaId, dueTime, endTime, freq, weekdays, monthDay, logicalDay(dueDate!, dueTime, user.dayEndsAt), endsOn],
  );
  return { ...outcome, seriesId: rows[0].id, after: rows[0].row };
}

async function changeTask(
  client: PoolClient,
  user: User,
  change: Extract<Change, { tool: "edit_task" | "set_task_status" }>,
  { today, expected = {}, isDry }: Options,
): Promise<Outcome> {
  const { rows } = await client.query<{ row: State & TaskRow & { status: string } }>(
    "SELECT to_jsonb(i) AS row FROM items i WHERE i.id = $2 AND (i.owner_id = $1 OR NOT i.is_private) FOR UPDATE",
    [user.id, change.id],
  );
  if (rows.length === 0) throw new ChangeError("This task no longer exists.", GONE);
  const [{ row }] = rows;
  let next: State;
  let outcome: Pick<Outcome, "kind" | "details">;
  if (change.tool === "edit_task") {
    const edited = editTask(row, change.set, today, user.dayEndsAt);
    if ("error" in edited) throw new ChangeError(edited.error, "U belešci ove obaveze više nema mesta.");
    next = edited.next;
    outcome = describeEdited(row, edited.next, change.set.areaName ?? "", today, user.dayEndsAt);
  } else {
    const { status, day } = change;
    if (row.status === status) next = {};
    else if (status === "open") next = { status, done_at: null, closed_by: null };
    else {
      // Podne sigurno pripada tom danu, kad god da se dan završava.
      const { rows: times } = await client.query<{ at: string }>(
        `SELECT to_jsonb(CASE WHEN $1::date IS NULL THEN now() ELSE ($1::date + time '12:00') AT TIME ZONE (SELECT timezone FROM settings) END) #>> '{}' AS at`,
        [day],
      );
      next = { status, done_at: times[0].at, closed_by: Number(user.id) };
    }
    outcome = { kind: status === "open" ? "reopen" : "finish", details: day ? `za ${formatShortDay(day, today)}` : "" };
  }
  const keys = Object.keys(next);
  if (keys.length === 0) throw new ChangeError("Nothing had to be changed: the task is already like that. Tell the user so.", "Obaveza je već takva.");
  const before = pick(row, keys);
  const result = { ...outcome, title: String(next.title ?? row.title), itemId: change.id, before };
  if (isDry) return { ...result, after: next };
  const saved = await setItem(client, user, change.id, expected, next);
  if (!saved) throw new ChangeError("The task was changed in the meantime.", CHANGED);
  return { ...result, after: pick(saved, keys) };
}

const setHabitDay = (client: PoolClient, id: string, day: Day, isDone: boolean) =>
  client.query(
    isDone ? "INSERT INTO habit_logs (habit_id, day) VALUES ($1, $2) ON CONFLICT (habit_id, day) DO NOTHING" : "DELETE FROM habit_logs WHERE habit_id = $1 AND day = $2",
    [id, day],
  );

async function checkHabit(client: PoolClient, user: User, { id, isDone, day }: Extract<Change, { tool: "check_habit" }>, { today, isDry }: Options): Promise<Outcome> {
  const { rows } = await client.query<{ name: string; wasDone: boolean }>(
    `SELECT h.name, EXISTS (SELECT 1 FROM habit_logs l WHERE l.habit_id = h.id AND l.day = $3) AS "wasDone"
     FROM habits h WHERE h.id = $2 AND h.owner_id = $1 AND h.archived_at IS NULL FOR UPDATE`,
    [user.id, id, day],
  );
  if (rows.length === 0) throw new ChangeError("This habit no longer exists.", "Ova navika je obrisana ili arhivirana.");
  const [{ name, wasDone }] = rows;
  if (wasDone === isDone) throw new ChangeError(`Nothing had to be changed: the habit is already ${isDone ? "checked off" : "not checked off"} for ${day}. Tell the user so.`, "Navika je već takva.");
  if (!isDry) await setHabitDay(client, id, day, isDone);
  return { kind: isDone ? "check" : "uncheck", title: name, details: formatShortDay(day, today), habitId: id, before: { day, isDone: wasDone }, after: { day, isDone } };
}

const apply = (client: PoolClient, user: User, change: Change, options: Options): Promise<Outcome> =>
  change.tool === "add_task" ? addTask(client, user, change, options)
  : change.tool === "check_habit" ? checkHabit(client, user, change, options)
  : changeTask(client, user, change, options);

/** Stalna obaveza dobija termine odmah, da može da se otvori. Ako ne uspe, dobija ih pri sledećem čitanju plana. */
const fillSeries = ({ seriesId }: Pick<Outcome, "seriesId">) =>
  seriesId ? ensureOccurrences().catch((error) => console.error("Stalna obaveza:", error)) : undefined;

const describe = ({ kind, title, details }: Pick<Outcome, "kind" | "title" | "details">, state: "done" | "ask") =>
  `${CHANGE_LABELS[kind][state]}${state === "done" ? ":" : ""} ${title}${details ? `, ${details}` : ""}`;

export type Made = { text: string; ref: PlannerRef | null; state: "done" | "pending" };

/** Radi izmenu, ili je samo pripremi kad mora da se potvrdi. Baca `ChangeError` kad ne može. */
export async function makeChange(user: User, change: Change, { questionId, today, mustConfirm }: { questionId: string; today: Day; mustConfirm: boolean }): Promise<Made> {
  const outcome = await transaction(async (client) => {
    // Pitanje je u međuvremenu moglo da bude obrisano zajedno sa chatom.
    const { rowCount } = await client.query("SELECT 1 FROM chat_messages WHERE id = $1 FOR KEY SHARE", [questionId]);
    if (rowCount !== 1) throw new ChangeError("This chat no longer exists, so nothing was changed.", GONE);
    const { rowCount: repeated } = await client.query(
      "SELECT 1 FROM rajka_changes WHERE question_id = $1 AND user_id = $2 AND request = $3::jsonb AND state IN ('done', 'pending')",
      [questionId, user.id, JSON.stringify(change)],
    );
    if (repeated) throw new ChangeError("This was already done for this message, so it was not repeated.", CHANGED);
    const result = await apply(client, user, change, { today, isDry: mustConfirm });
    await client.query(
      `INSERT INTO rajka_changes (user_id, question_id, kind, item_id, series_id, habit_id, title, details, request, before, after, state)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        user.id, questionId, result.kind, result.itemId ?? null, result.seriesId ?? null, result.habitId ?? null, result.title, result.details,
        JSON.stringify(change), JSON.stringify(result.before), JSON.stringify(result.after), mustConfirm ? "pending" : "done",
      ],
    );
    return result;
  });
  await fillSeries(outcome);
  const itemId = outcome.itemId ?? (outcome.seriesId && (await firstOf(outcome.seriesId)));
  return {
    text: describe(outcome, mustConfirm ? "ask" : "done"),
    state: mustConfirm ? "pending" : "done",
    ref: outcome.habitId ? { kind: "habit", id: outcome.habitId, name: outcome.title } : itemId ? { kind: "task", id: itemId, name: outcome.title } : null,
  };
}

const FIRST_OF_SERIES = "(SELECT i.id FROM items i WHERE i.series_id = c.series_id ORDER BY i.occurrence_date LIMIT 1)";
async function firstOf(seriesId: string): Promise<string | null> {
  const { rows } = await db().query<{ id: string }>("SELECT id FROM items WHERE series_id = $1 ORDER BY occurrence_date LIMIT 1", [seriesId]);
  return rows[0]?.id ?? null;
}

type Stored = { id: string; questionId: string; kind: ChangeKind; title: string; details: string; state: ChangeState; itemId: string | null; habitId: string | null };
const STORED = `SELECT c.id, c.question_id AS "questionId", c.kind, c.title, c.details, c.state, coalesce(c.item_id, ${FIRST_OF_SERIES}) AS "itemId", c.habit_id AS "habitId" FROM rajka_changes c`;
const toNote = ({ id, kind, title, details, state, itemId, habitId }: Stored): ChangeNote => ({
  id, kind, title, details, state,
  ref: itemId ? { kind: "task", id: itemId, name: title } : habitId ? { kind: "habit", id: habitId, name: title } : null,
});

/** Šta je promenjeno zbog kog pitanja u ovom chatu, samo za nalog koji je pitao. */
export async function getChanges(user: User, chatId: string): Promise<Map<string, ChangeNote[]>> {
  const { rows } = await db().query<Stored>(`${STORED} JOIN chat_messages m ON m.id = c.question_id WHERE m.chat_id = $2 AND c.user_id = $1 ORDER BY c.id`, [user.id, chatId]);
  const groups = Map.groupBy(rows, ({ questionId }) => questionId);
  return new Map([...groups].map(([id, changes]) => [id, changes.map(toNote)]));
}

/** Šta je na isto pitanje već urađeno ili čeka potvrdu, da nov odgovor to ne ponovi. */
export async function getLiveChanges(user: User, questionId: string): Promise<{ text: string; ref: PlannerRef | null }[]> {
  const { rows } = await db().query<Stored>(`${STORED} WHERE c.question_id = $2 AND c.user_id = $1 AND c.state IN ('done', 'pending') ORDER BY c.id`, [user.id, questionId]);
  return rows.map((row) => ({ text: `${describe(row, row.state === "done" ? "done" : "ask")}${row.state === "pending" ? " (waits for the user's tap on Potvrdi)" : ""}`, ref: toNote(row).ref }));
}

type Row = { kind: ChangeKind; item_id: string | null; series_id: string | null; habit_id: string | null; request: Change; before: State; after: State };

/** Izmena koja čeka jedan od dva dodira. Dva istovremena dodira idu jedan za drugim. */
async function takeChange(client: PoolClient, user: User, id: string, state: ChangeState): Promise<Row> {
  const { rows } = await client.query<Row>(
    "SELECT kind, item_id, series_id, habit_id, request, before, after FROM rajka_changes WHERE id = $2 AND user_id = $1 AND state = $3 FOR UPDATE",
    [user.id, id, state],
  );
  if (rows.length === 0) throw new ChangeError("Not available.", "Ova izmena više nije dostupna. Osveži stranu.");
  return rows[0];
}
const setState = (client: PoolClient, id: string, state: ChangeState) => client.query("UPDATE rajka_changes SET state = $2 WHERE id = $1", [id, state]);

/** Vraća ono što je pisalo pre izmene, ali samo ako to u međuvremenu niko nije menjao. */
export const undoChange = (user: User, id: string): Promise<void> =>
  transaction(async (client) => {
    const { kind, item_id, series_id, habit_id, before, after } = await takeChange(client, user, id, "done");
    const changed = () => new ChangeError("Changed.", CHANGED);
    if (kind === "add" && series_id) {
      const { rowCount } = await client.query("SELECT 1 FROM series s WHERE s.id = $2 AND s.owner_id = $1 AND to_jsonb(s) @> $3::jsonb FOR UPDATE", [user.id, series_id, JSON.stringify(after)]);
      if (rowCount !== 1) throw changed();
      // Već završeni termini ostaju, kao i kad se ponavljanje prekine rukom.
      await client.query("DELETE FROM items WHERE series_id = $1 AND status = 'open'", [series_id]);
      await client.query("DELETE FROM series WHERE id = $1", [series_id]);
    } else if (kind === "add") {
      // Kad je u međuvremenu obrisana, nema šta da se vraća.
      if (item_id) {
        const { rowCount } = await client.query("DELETE FROM items i WHERE i.id = $2 AND i.owner_id = $1 AND to_jsonb(i) @> $3::jsonb", [user.id, item_id, JSON.stringify(after)]);
        if (rowCount !== 1) throw changed();
      }
    } else if (kind === "check" || kind === "uncheck") {
      const { rowCount } = await client.query("SELECT 1 FROM habits WHERE id = $1 AND owner_id = $2 FOR UPDATE", [habit_id, user.id]);
      if (rowCount !== 1 || !habit_id) throw new ChangeError("Gone.", "Ova navika više ne postoji.");
      await setHabitDay(client, habit_id, String(before.day), before.isDone === true);
    } else {
      if (!item_id) throw new ChangeError("Gone.", GONE);
      if (!(await setItem(client, user, item_id, after, before))) throw changed();
    }
    await setState(client, id, "undone");
  });

export const confirmChange = async (user: User, id: string, today: Day): Promise<void> => {
  const outcome = await transaction(async (client) => {
    const { kind, item_id, habit_id, request, before } = await takeChange(client, user, id, "pending");
    if (kind !== "add" && !item_id && !habit_id) throw new ChangeError("Gone.", GONE);
    // Dok je čekala potvrdu, obaveza je mogla da se promeni, pa se proverava da li još piše ono što je bilo.
    const result = await apply(client, user, request, { today, expected: item_id ? before : undefined });
    await client.query(
      `UPDATE rajka_changes SET state = 'done', item_id = $2, series_id = $3, habit_id = $4, title = $5, details = $6, before = $7, after = $8 WHERE id = $1`,
      [id, result.itemId ?? null, result.seriesId ?? null, result.habitId ?? null, result.title, result.details, JSON.stringify(result.before), JSON.stringify(result.after)],
    );
    return result;
  });
  await fillSeries(outcome);
};

export const cancelChange = (user: User, id: string): Promise<void> =>
  transaction(async (client) => {
    await takeChange(client, user, id, "pending");
    await setState(client, id, "cancelled");
  });
