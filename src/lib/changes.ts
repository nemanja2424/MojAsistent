import "server-only";
import type { PoolClient } from "pg";
import {
  BULK_KINDS, canUndo, CHANGE_LABELS, countTasksText, describeAdded, describeBulk, describeEdited, describeHabitInput, describeReminder, editTask,
  type Change, type ChangeKind, type ChangeNote, type ChangeState, type TaskRow,
} from "./change-tools";
import { addDays, formatShortDay, logicalDay, type Day } from "./day";
import { db, transaction } from "./db";
import type { PlannerRef } from "./planner-refs";
import { dayOf, nextReminder, planReminder, remindAt, timeOf, toRepeatChoice, type LocalTime } from "./reminder";
import { describeRule, toRule, type RepeatRule } from "./repeat";
import { changeFollowing, endSeries, ensureOccurrences, startRepeating } from "./series";
import type { User } from "./session";
import { getNow } from "./settings";
import type { HabitInput, ItemInput, ItemStatus } from "./types";

// Rajkine izmene obaveza, navika i podsetnika. Prava su ista kao kad se menja rukom: tuđe privatno se ne vidi i ne menja, navike su lične,
// a zajedničku obavezu briše i njenu privatnost menja samo onaj ko ju je dodao.
// Svaka izmena se upisuje zajedno sa onim što je pisalo pre nje, pa može da se poništi. Trajno brisanje ne može.

/** Izmena ne može da se uradi. Poruka je na engleskom i ide modelu, a `forUser` ispod dugmeta „Potvrdi“. */
export class ChangeError extends Error {
  constructor(message: string, readonly forUser: string) {
    super(message);
  }
}
const GONE = "Ova stavka više ne postoji.";
const CHANGED = "Ovo je u međuvremenu promenjeno. Otvori ga i pogledaj.";
const changed = () => new ChangeError("It was changed in the meantime.", CHANGED);
const same = () => new ChangeError("Nothing had to be changed: it is already like that. Tell the user so.", "Već je tako.");
const missing = () => new ChangeError("This task no longer exists.", GONE);
const notOwner = () => new ChangeError("Only the one who added this shared task can do that.", "Ovo može samo onaj ko je obavezu dodao.");

type State = Record<string, unknown>;
/** Celi redovi, kad jedna izmena menja više njih. */
type Rows = { series: State[]; items: State[] };
const isRows = (state: State): state is State & Rows => Array.isArray(state.items) && Array.isArray(state.series);

type Outcome = { kind: ChangeKind; title: string; details: string; itemId?: string; seriesId?: string; habitId?: string; reminderId?: string; before: State; after: State };
/** `expected` je ono što mora i dalje da piše, a `isDry` samo računa šta bi se promenilo. */
type Options = { today: Day; now: LocalTime; expected?: State; isDry?: boolean };
type ItemRow = State & TaskRow & { id: number; owner_id: number; status: ItemStatus; series_id: number | null; occurrence_date: Day | null };

const pick = (row: State, keys: string[]): State => Object.fromEntries(keys.map((key) => [key, row[key]]));
const ITEM_KEYS = ["kind", "title", "note", "is_private", "area_id", "due_date", "due_time", "end_time", "remind_at", "status"];
const HABIT_KEYS = ["name", "area_id", "schedule", "weekdays", "weekly_target"];

// --- redovi ---

/** Upisuje samo zadata polja, i samo ako ostala pišu kako se očekuje. Vraća nov red, ili null. */
async function setItem(client: PoolClient, user: User, id: string, expected: State, next: State): Promise<State | null> {
  const { rows } = await client.query<{ row: State }>(
    `UPDATE items i SET (kind, title, note, is_private, area_id, due_date, due_time, end_time, remind_at, status, done_at, closed_by, series_id, occurrence_date) =
       (SELECT r.kind, r.title, r.note, r.is_private, r.area_id, r.due_date, r.due_time, r.end_time, r.remind_at, r.status, r.done_at, r.closed_by, r.series_id, r.occurrence_date
        FROM jsonb_populate_record(i, $4::jsonb) r)
     WHERE i.id = $2 AND (i.owner_id = $1 OR NOT i.is_private) AND to_jsonb(i) @> $3::jsonb
     RETURNING to_jsonb(i) AS row`,
    [user.id, id, JSON.stringify(expected), JSON.stringify(next)],
  );
  return rows[0]?.row ?? null;
}

async function setHabit(client: PoolClient, user: User, id: string, expected: State, next: State): Promise<State | null> {
  const { rows } = await client.query<{ row: State }>(
    `UPDATE habits h SET (name, area_id, schedule, weekdays, weekly_target, archived_at) =
       (SELECT r.name, r.area_id, r.schedule, r.weekdays, r.weekly_target, r.archived_at FROM jsonb_populate_record(h, $4::jsonb) r)
     WHERE h.id = $2 AND h.owner_id = $1 AND to_jsonb(h) @> $3::jsonb
     RETURNING to_jsonb(h) AS row`,
    [user.id, id, JSON.stringify(expected), JSON.stringify(next)],
  );
  return rows[0]?.row ?? null;
}

async function readRows(client: PoolClient, table: "items" | "series", ids: unknown[]): Promise<State[]> {
  const { rows } = await client.query<{ row: State }>(`SELECT to_jsonb(r) AS row FROM ${table} r WHERE r.id = ANY ($1::bigint[]) ORDER BY r.id`, [ids]);
  return rows.map(({ row }) => row);
}
const idsOf = (rows: State[]) => rows.map(({ id }) => id);

/** Zaključava redove i proverava da svi još pišu isto. */
async function requireSame(client: PoolClient, user: User, { series, items }: Rows): Promise<void> {
  for (const [table, rows, ignored] of [["series", series, "generated_until"], ["items", items, "updated_at"]] as const) {
    if (rows.length === 0) continue;
    const { rowCount } = await client.query(
      `SELECT 1 FROM jsonb_array_elements($2::jsonb) AS p(saved) JOIN ${table} r ON r.id = (p.saved->>'id')::bigint
       WHERE (r.owner_id = $1 OR NOT r.is_private) AND to_jsonb(r) @> (p.saved - $3::text) FOR UPDATE OF r`,
      [user.id, JSON.stringify(rows), ignored],
    );
    if (rowCount !== rows.length) throw changed();
  }
}

/** Vraća redove iz `before` umesto onih iz `after`: promenjene menja, obrisane upisuje ponovo, a dodate briše. */
async function restoreRows(client: PoolClient, user: User, before: Rows, after: Rows): Promise<void> {
  await requireSame(client, user, after);
  const [oldSeries, newSeries, newItems] = [new Set(idsOf(before.series)), new Set(idsOf(after.series)), new Set(idsOf(after.items))];
  for (const row of before.series) {
    if (newSeries.has(row.id)) {
      await client.query(
        `UPDATE series s SET (kind, title, note, is_private, area_id, freq, weekdays, month_day, "time", end_time, starts_on, ends_on, generated_until, remind_days, remind_time) =
           (SELECT r.kind, r.title, r.note, r.is_private, r.area_id, r.freq, r.weekdays, r.month_day, r."time", r.end_time, r.starts_on, r.ends_on, r.generated_until, r.remind_days, r.remind_time
            FROM jsonb_populate_record(s, $2::jsonb) r) WHERE s.id = $1`,
        [row.id, JSON.stringify(row)],
      );
      // Termine napravljene posle izmene pravi ponovo `ensureOccurrences`, po starom pravilu.
      await client.query("DELETE FROM items WHERE series_id = $1 AND status = 'open' AND occurrence_date > $2", [row.id, row.generated_until]);
    } else await insertRows(client, "series", [row]);
  }
  for (const row of before.items) {
    if (newItems.has(row.id) && !(await setItem(client, user, String(row.id), {}, row))) throw changed();
  }
  await insertRows(client, "items", before.items.filter(({ id }) => !newItems.has(id)));
  for (const { id } of after.series) {
    if (oldSeries.has(id)) continue;
    await client.query("DELETE FROM items WHERE series_id = $1 AND status = 'open'", [id]);
    await client.query("DELETE FROM series WHERE id = $1", [id]);
  }
}

async function insertRows(client: PoolClient, table: "items" | "series", rows: State[]) {
  if (rows.length > 0) await client.query(`INSERT INTO ${table} OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [JSON.stringify(rows)]);
}

// --- obaveze ---

async function addTask(client: PoolClient, user: User, change: Extract<Change, { tool: "add_task" }>, { today, isDry }: Options): Promise<Outcome> {
  const { item, repeat } = change;
  const outcome = { kind: "add" as const, title: item.title, details: describeAdded(change, today, user.dayEndsAt), before: {}, after: {} };
  if (isDry) return outcome;
  const { kind, title, note, isPrivate, areaId, dueDate, dueTime, endTime } = item;
  // Zahtev koji je čekao potvrdu mogao je da nastane pre nego što su postojali podsetnici.
  const reminder = remindAt(item.reminder ?? null, item);
  if (!repeat) {
    const { rows } = await client.query<{ id: string; row: State }>(
      `INSERT INTO items AS i (owner_id, kind, title, note, is_private, area_id, due_date, due_time, end_time, remind_at)
       VALUES ($1, $2, $3, $4, $5, (SELECT a.id FROM areas a WHERE a.id = $6 AND (a.owner_id IS NULL OR a.owner_id = $1)), $7, $8, $9, $10)
       RETURNING i.id, to_jsonb(i) AS row`,
      [user.id, kind, title, note, isPrivate, areaId, dueDate, dueTime, endTime, reminder],
    );
    return { ...outcome, itemId: rows[0].id, after: pick(rows[0].row, ITEM_KEYS) };
  }
  const { freq, weekdays, monthDay, endsOn } = repeat;
  // Termine posle ovoga pravi `ensureOccurrences`, kao i za rukom dodatu stalnu obavezu.
  const { rows } = await client.query<{ id: string; row: State }>(
    `INSERT INTO series AS s (owner_id, kind, title, note, is_private, area_id, "time", end_time, freq, weekdays, month_day, starts_on, ends_on, generated_until, remind_days, remind_time)
     VALUES ($1, $2, $3, $4, $5, (SELECT a.id FROM areas a WHERE a.id = $6 AND (a.owner_id IS NULL OR a.owner_id = $1)),
             $7, $8, $9, $10, $11, $12::date, $13, $12::date - 1, $14::timestamp::date - $15::date, $14::timestamp::time)
     RETURNING s.id, to_jsonb(s) - 'generated_until' AS row`,
    [
      user.id, kind, title, note, isPrivate, areaId, dueTime, endTime, freq, weekdays, monthDay, logicalDay(dueDate!, dueTime, user.dayEndsAt), endsOn,
      reminder, dueDate,
    ],
  );
  return { ...outcome, seriesId: rows[0].id, after: rows[0].row };
}

const lockItem = async (client: PoolClient, user: User, id: string): Promise<ItemRow> => {
  const { rows } = await client.query<{ row: ItemRow }>("SELECT to_jsonb(i) AS row FROM items i WHERE i.id = $2 AND (i.owner_id = $1 OR NOT i.is_private) FOR UPDATE", [user.id, id]);
  if (rows.length === 0) throw missing();
  return rows[0].row;
};
const isOwn = (user: User, row: ItemRow) => String(row.owner_id) === user.id;

/** Prazno kad je status već takav. Bez dana važi sadašnji trenutak. */
async function nextStatus(client: PoolClient, user: User, row: ItemRow, status: ItemStatus, day: Day | null): Promise<State> {
  if (row.status === status) return {};
  if (status !== "done") return { status, done_at: null, closed_by: status === "open" ? null : Number(user.id) };
  // Podne sigurno pripada tom danu, kad god da se dan završava.
  const { rows } = await client.query<{ at: string }>(
    `SELECT to_jsonb(CASE WHEN $1::date IS NULL THEN now() ELSE ($1::date + time '12:00') AT TIME ZONE (SELECT timezone FROM settings) END) #>> '{}' AS at`,
    [day],
  );
  return { status, done_at: rows[0].at, closed_by: Number(user.id) };
}

const STATUS_KINDS = { done: "finish", open: "reopen", dropped: "drop" } as const;

type EditChange = Extract<Change, { tool: "edit_task" }>;
function readEdit(user: User, row: ItemRow, set: EditChange["set"], { today, now }: Pick<Options, "today" | "now">): Partial<TaskRow> {
  const edited = editTask(row, set, today, user.dayEndsAt);
  if ("error" in edited) throw new ChangeError(edited.error, "U belešci ove obaveze više nema mesta.");
  if ("is_private" in edited.next && !isOwn(user, row)) throw notOwner();
  if (set.reminder && edited.next.remind_at && edited.next.remind_at <= now) {
    throw new ChangeError(`The reminder would be at ${edited.next.remind_at.replace("T", " ")}, which is in the past. It is now ${now.replace("T", " ")}. Ask the user when to remind them.`, "Vreme podsetnika je već prošlo.");
  }
  return edited.next;
}

async function changeTask(
  client: PoolClient,
  user: User,
  change: EditChange | Extract<Change, { tool: "set_task_status" }>,
  { today, now, expected = {}, isDry }: Options,
): Promise<Outcome> {
  const row = await lockItem(client, user, change.id);
  let next: State;
  let outcome: Pick<Outcome, "kind" | "details">;
  if (change.tool === "edit_task") {
    const edited = readEdit(user, row, change.set, { today, now });
    next = edited;
    outcome = describeEdited(row, edited, change.set.areaName ?? "", today, user.dayEndsAt);
  } else {
    const { status, day } = change;
    next = await nextStatus(client, user, row, status, day);
    outcome = { kind: STATUS_KINDS[status], details: day ? `za ${formatShortDay(day, today)}` : "" };
  }
  const keys = Object.keys(next);
  if (keys.length === 0) throw same();
  const result = { ...outcome, title: String(next.title ?? row.title), itemId: change.id, before: pick(row, keys) };
  if (isDry) return { ...result, after: next };
  const saved = await setItem(client, user, change.id, expected, next);
  if (!saved) throw changed();
  return { ...result, after: pick(saved, keys) };
}

/** Tuđa privatna oblast se šalje kao prazna, kao i sa ekrana, jer je upit tada ostavlja. */
async function toInput(client: PoolClient, user: User, row: TaskRow): Promise<ItemInput> {
  const { rows } = await client.query<{ id: string }>("SELECT id FROM areas WHERE id = $2 AND (owner_id IS NULL OR owner_id = $1)", [user.id, row.area_id]);
  return {
    kind: row.kind, title: row.title, note: row.note, isPrivate: row.is_private, areaId: rows[0]?.id ?? null,
    dueDate: row.due_date, dueTime: row.due_time, endTime: row.end_time,
    reminder: row.remind_at ? { day: dayOf(row.remind_at), time: timeOf(row.remind_at) } : null,
  };
}

/** Ovaj i svi naredni termini stalne obaveze. */
async function changeAllFollowing(client: PoolClient, user: User, { id, set }: EditChange, { today, now, expected, isDry }: Options): Promise<Outcome> {
  if (expected && isRows(expected)) await requireSame(client, user, expected);
  const row = await lockItem(client, user, id);
  if (row.series_id === null) throw new ChangeError('This task does not repeat, so there are no following dates. Use scope "one".', "Ova obaveza se ne ponavlja.");
  const next = readEdit(user, row, set, { today, now });
  if (Object.keys(next).length === 0) throw same();
  if (row.due_date === null) throw new ChangeError("This date of the task has no day, so the following ones cannot be changed with it.", "Prvo ovom terminu upiši datum.");
  const { rows } = await client.query<{ id: string }>(
    `SELECT i.id FROM items i JOIN series s ON s.id = i.series_id
     WHERE i.series_id = $2 AND (i.id = $3 OR (i.occurrence_date > $4 AND i.status = 'open')) AND (i.owner_id = $1 OR NOT i.is_private) AND (s.owner_id = $1 OR NOT s.is_private)
     FOR UPDATE`,
    [user.id, row.series_id, id, row.occurrence_date],
  );
  if (rows.length === 0) throw missing();
  const ids = rows.map((item) => item.id);
  const read = async (): Promise<Rows> => ({ series: await readRows(client, "series", [row.series_id]), items: await readRows(client, "items", ids) });
  const { details } = describeEdited(row, next, set.areaName ?? "", today, user.dayEndsAt);
  const outcome = { kind: "follow" as const, title: next.title ?? row.title, details, itemId: id, before: await read(), after: {} };
  if (isDry) return outcome;
  await changeFollowing(client, user.id, id, await toInput(client, user, { ...row, ...next }));
  return { ...outcome, after: await read() };
}

/** Od obične obaveze pravi stalnu, sa njom kao prvim terminom. */
async function makeRepeating(client: PoolClient, user: User, { id, set, repeat }: EditChange, { today, now, expected, isDry }: Options): Promise<Outcome> {
  if (expected && isRows(expected)) await requireSame(client, user, expected);
  const row = await lockItem(client, user, id);
  if (!isOwn(user, row)) throw notOwner();
  if (row.series_id !== null) throw new ChangeError("This task already repeats. To change how, use stop_repeat and then add_task.", "Ova obaveza se već ponavlja.");
  if (row.status !== "open") throw new ChangeError("This task is closed. Return it to the plan first.", "Ova obaveza je zatvorena.");
  const next = readEdit(user, row, row.due_date === null && !set.day ? { ...set, day: today } : set, { today, now });
  const item = await toInput(client, user, { ...row, ...next });
  if (!item.dueDate) throw new ChangeError("A repeating task needs a day.", "Stalna obaveza mora da ima datum.");
  const startsOn = logicalDay(item.dueDate, item.dueTime?.slice(0, 5) ?? null, user.dayEndsAt);
  const rule = toRule(repeat!, startsOn);
  if (rule.endsOn && rule.endsOn <= startsOn) throw new ChangeError('"until" must be after the day of the task.', "Kraj ponavljanja mora da bude posle ovog termina.");
  const outcome = { kind: "repeat" as const, title: item.title, details: describeRule(rule, today).toLowerCase(), itemId: id, before: { series: [], items: [row] }, after: {} };
  if (isDry) return outcome;
  // Za obavezu iz prošlosti ne prave se termini koji su već prošli.
  const seriesId = await startRepeating(client, user.id, id, item, rule, startsOn, addDays(today, -1));
  if (!seriesId) throw changed();
  return { ...outcome, seriesId, after: { series: await readRows(client, "series", [seriesId]), items: await readRows(client, "items", [id]) } };
}

async function stopRepeating(client: PoolClient, user: User, { id, lastDay }: Extract<Change, { tool: "stop_repeat" }>, { today, expected, isDry }: Options): Promise<Outcome> {
  if (expected && isRows(expected)) await requireSame(client, user, expected);
  const row = await lockItem(client, user, id);
  if (row.series_id === null) throw new ChangeError("This task does not repeat.", "Ova obaveza se ne ponavlja.");
  if (!isOwn(user, row)) throw notOwner();
  const last = lastDay ?? addDays(row.occurrence_date!, -1);
  const { rows } = await client.query<{ id: string }>("SELECT id FROM items WHERE series_id = $1 AND occurrence_date > $2 FOR UPDATE", [row.series_id, last]);
  const ids = rows.map((item) => item.id);
  const read = async (): Promise<Rows> => ({ series: await readRows(client, "series", [row.series_id]), items: await readRows(client, "items", ids) });
  const before = await read();
  const endsOn = before.series[0]?.ends_on;
  if (typeof endsOn === "string" && endsOn <= last) throw same();
  const outcome = { kind: "stop" as const, title: row.title, details: `nema termina posle ${formatShortDay(last, today)}`, before, after: {} };
  if (isDry) return outcome;
  await endSeries(client, String(row.series_id), last);
  return { ...outcome, after: await read() };
}

async function deleteTask(client: PoolClient, user: User, { id }: Extract<Change, { tool: "delete_task" }>, { today, expected = {}, isDry }: Options): Promise<Outcome> {
  const row = await lockItem(client, user, id);
  if (!isOwn(user, row)) throw notOwner();
  const day = row.due_date && logicalDay(row.due_date, row.due_time?.slice(0, 5) ?? null, user.dayEndsAt);
  const outcome = { kind: "delete" as const, title: row.title, details: day ? formatShortDay(day, today) : "", before: {}, after: {} };
  if (isDry) return { ...outcome, itemId: id, before: pick(row, ITEM_KEYS) };
  const { rowCount } = await client.query("DELETE FROM items i WHERE i.id = $2 AND i.owner_id = $1 AND to_jsonb(i) @> $3::jsonb", [user.id, id, JSON.stringify(expected)]);
  if (rowCount !== 1) throw changed();
  return outcome;
}

const BULK_STATUS = { finish: "done", reopen: "open", drop: "dropped" } as const;

/** Isto sa više obaveza: sve ili ništa. */
async function changeTasks(client: PoolClient, user: User, change: Extract<Change, { tool: "change_tasks" }>, { today, now, expected, isDry }: Options): Promise<Outcome> {
  if (expected && isRows(expected)) await requireSame(client, user, expected);
  const { ids, action, day, areaId } = change;
  const { rows } = await client.query<{ row: ItemRow }>(
    "SELECT to_jsonb(i) AS row FROM items i WHERE i.id = ANY ($2::bigint[]) AND (i.owner_id = $1 OR NOT i.is_private) ORDER BY i.due_date NULLS LAST, i.id FOR UPDATE",
    [user.id, ids],
  );
  if (rows.length === 0) throw missing();
  // Tuđu zajedničku obavezu ne briše i ne menja joj privatnost.
  const isOwnerOnly = action === "delete" || action === "private" || action === "shared";
  const allowed = rows.map(({ row }) => row).filter((row) => !isOwnerOnly || isOwn(user, row));
  if (allowed.length === 0) throw notOwner();
  const steps: { row: ItemRow; next: State }[] = [];
  for (const row of allowed) {
    const next: State =
      action === "delete" ? {}
      : action === "finish" || action === "reopen" || action === "drop" ? await nextStatus(client, user, row, BULK_STATUS[action], day)
      : readEdit(user, row, action === "move" ? { day } : action === "area" ? { areaId } : { isPrivate: action === "private" }, { today, now });
    if (action === "delete" || Object.keys(next).length > 0) steps.push({ row, next });
  }
  if (steps.length === 0) throw same();
  const items = steps.map(({ row }) => row);
  const outcome = {
    kind: BULK_KINDS[action], title: countTasksText(items.length),
    details: describeBulk(change, items.map(({ title }) => title), rows.length - allowed.length, today), before: { series: [], items }, after: {},
  };
  if (isDry) return outcome;
  if (action === "delete") {
    await client.query("DELETE FROM items WHERE owner_id = $1 AND id = ANY ($2::bigint[])", [user.id, idsOf(items)]);
    return { ...outcome, before: {} };
  }
  const saved: State[] = [];
  for (const { row, next } of steps) {
    const now = await setItem(client, user, String(row.id), {}, next);
    if (!now) throw changed();
    saved.push(now);
  }
  return { ...outcome, after: { series: [], items: saved } };
}

// --- navike ---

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

type HabitRow = State & { name: string; area_id: number | null; schedule: HabitInput["schedule"]; weekdays: number[] | null; weekly_target: number | null; archived_at: string | null };

async function addHabit(client: PoolClient, user: User, { habit, areaName }: Extract<Change, { tool: "add_habit" }>, { today, isDry }: Options): Promise<Outcome> {
  const outcome = { kind: "habit_add" as const, title: habit.name, details: describeHabitInput(habit, areaName), before: {}, after: {} };
  if (isDry) return outcome;
  const { rows } = await client.query<{ id: string; row: State }>(
    `INSERT INTO habits AS h (name, area_id, schedule, weekdays, weekly_target, owner_id, started_on, sort_order)
     VALUES ($1, (SELECT a.id FROM areas a WHERE a.id = $2 AND (a.owner_id IS NULL OR a.owner_id = $6)),
             $3, $4, $5, $6, $7, (SELECT coalesce(max(sort_order), 0) + 1 FROM habits WHERE owner_id = $6))
     RETURNING h.id, to_jsonb(h) AS row`,
    [habit.name, habit.areaId, habit.schedule, habit.weekdays, habit.weeklyTarget, user.id, today],
  );
  return { ...outcome, habitId: rows[0].id, after: pick(rows[0].row, [...HABIT_KEYS, "archived_at"]) };
}

async function changeHabit(client: PoolClient, user: User, change: Extract<Change, { tool: "edit_habit" | "manage_habit" }>, { expected = {}, isDry }: Options): Promise<Outcome> {
  const { rows } = await client.query<{ row: HabitRow; now: string }>(
    "SELECT to_jsonb(h) AS row, to_jsonb(now()) #>> '{}' AS now FROM habits h WHERE h.id = $2 AND h.owner_id = $1 FOR UPDATE",
    [user.id, change.id],
  );
  if (rows.length === 0) throw new ChangeError("This habit no longer exists.", "Ova navika više ne postoji.");
  const [{ row, now }] = rows;
  let next: State = {};
  let outcome: Pick<Outcome, "kind" | "details">;
  if (change.tool === "manage_habit") {
    if (change.action === "delete") {
      const deleted = { kind: "habit_delete" as const, title: row.name, details: "", before: {}, after: {} };
      if (isDry) return { ...deleted, habitId: change.id, before: pick(row, HABIT_KEYS) };
      const { rowCount } = await client.query("DELETE FROM habits h WHERE h.id = $2 AND h.owner_id = $1 AND to_jsonb(h) @> $3::jsonb", [user.id, change.id, JSON.stringify(expected)]);
      if (rowCount !== 1) throw changed();
      return deleted;
    }
    const isArchiving = change.action === "archive";
    if (isArchiving !== (row.archived_at !== null)) next = { archived_at: isArchiving ? now : null };
    outcome = { kind: isArchiving ? "habit_archive" : "habit_restore", details: "" };
  } else {
    const { name, areaId, schedule, weekdays = null, weeklyTarget = null } = change.set;
    if (name !== undefined && name !== row.name) next.name = name;
    if (areaId !== undefined && areaId !== (row.area_id === null ? null : String(row.area_id))) next.area_id = areaId === null ? null : Number(areaId);
    const isRescheduled = schedule !== undefined && (schedule !== row.schedule || String(weekdays ?? "") !== String(row.weekdays ?? "") || weeklyTarget !== row.weekly_target);
    if (isRescheduled) Object.assign(next, { schedule, weekdays, weekly_target: weeklyTarget });
    const details = [
      next.name !== undefined && `ranije „${row.name}“`,
      isRescheduled && describeHabitInput({ schedule, weekdays, weeklyTarget }, ""),
      "area_id" in next && (next.area_id === null ? "bez oblasti" : `oblast ${change.areaName}`),
    ].filter(Boolean).join(", ");
    outcome = { kind: "habit_edit", details };
  }
  const keys = Object.keys(next);
  if (keys.length === 0) throw same();
  const result = { ...outcome, title: String(next.name ?? row.name), habitId: change.id, before: pick(row, keys) };
  if (isDry) return { ...result, after: next };
  const saved = await setHabit(client, user, change.id, expected, next);
  if (!saved) throw changed();
  return { ...result, after: pick(saved, keys) };
}

// --- samostalni podsetnici ---

type ReminderRow = State & {
  id: number; owner_id: number; is_private: boolean; title: string; note: string; remind_at: string;
  freq: RepeatRule["freq"] | null; weekdays: number[] | null; month_day: number | null; ends_on: Day | null;
};
const REMINDER_KEYS = ["title", "note", "is_private", "remind_at", "sent_at", "freq", "weekdays", "month_day", "ends_on"];
const noReminder = () => new ChangeError("This reminder no longer exists.", "Ovaj podsetnik više ne postoji.");
const ruleOf = ({ freq, weekdays, month_day, ends_on }: ReminderRow): RepeatRule | null => freq && { freq, weekdays, monthDay: month_day, endsOn: ends_on };
const toColumns = (rule: RepeatRule): State => ({ freq: rule.freq, weekdays: rule.weekdays, month_day: rule.monthDay, ends_on: rule.endsOn });

async function setReminder(client: PoolClient, user: User, id: string, expected: State, next: State): Promise<State | null> {
  const { rows } = await client.query<{ row: State }>(
    `UPDATE reminders r SET (title, note, is_private, remind_at, sent_at, freq, weekdays, month_day, ends_on) =
       (SELECT n.title, n.note, n.is_private, n.remind_at, n.sent_at, n.freq, n.weekdays, n.month_day, n.ends_on FROM jsonb_populate_record(r, $4::jsonb) n)
     WHERE r.id = $2 AND r.item_id IS NULL AND (r.owner_id = $1 OR NOT r.is_private) AND to_jsonb(r) @> $3::jsonb
     RETURNING to_jsonb(r) AS row`,
    [user.id, id, JSON.stringify(expected), JSON.stringify(next)],
  );
  return rows[0]?.row ?? null;
}

async function addReminder(client: PoolClient, user: User, { reminder, at: planned }: Extract<Change, { tool: "add_reminder" }>, { today, now, isDry }: Options): Promise<Outcome> {
  const { title, note, isPrivate, repeat } = reminder;
  // Dok je čekao potvrdu, vreme je moglo da prođe.
  const plan = planReminder({ day: dayOf(planned), time: timeOf(planned), repeat }, now);
  if ("error" in plan) throw new ChangeError("This time is in the past.", plan.error);
  const outcome = { kind: "reminder_add" as const, title, details: describeReminder(reminder, plan.at, today), before: {}, after: {} };
  if (isDry) return outcome;
  const { rows } = await client.query<{ id: string; row: State }>(
    `INSERT INTO reminders AS r (owner_id, title, note, is_private, remind_at, freq, weekdays, month_day, ends_on)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING r.id, to_jsonb(r) AS row`,
    [user.id, title, note, isPrivate, plan.at, repeat?.freq, repeat?.weekdays, repeat?.monthDay, repeat?.endsOn],
  );
  return { ...outcome, reminderId: rows[0].id, after: pick(rows[0].row, REMINDER_KEYS) };
}

async function changeReminder(
  client: PoolClient,
  user: User,
  change: Extract<Change, { tool: "edit_reminder" | "delete_reminder" }>,
  { today, now, expected = {}, isDry }: Options,
): Promise<Outcome> {
  const { id } = change;
  const { rows } = await client.query<{ row: ReminderRow }>(
    "SELECT to_jsonb(r) AS row FROM reminders r WHERE r.id = $2 AND r.item_id IS NULL AND (r.owner_id = $1 OR NOT r.is_private) FOR UPDATE",
    [user.id, id],
  );
  if (rows.length === 0) throw noReminder();
  const [{ row }] = rows;
  const isOwner = String(row.owner_id) === user.id;
  const rule = ruleOf(row);
  const saved = row.remind_at.slice(0, 16);
  const current = rule && saved <= now ? (nextReminder(rule, dayOf(saved), timeOf(saved), now) ?? saved) : saved;
  const describeRow = (from: ReminderRow, at: LocalTime) => describeReminder({ note: from.note, isPrivate: from.is_private, repeat: ruleOf(from) }, at, today);
  const onlyOwner = () => new ChangeError("Only the one who added this shared reminder can do that.", "Ovo može samo onaj ko je podsetnik dodao.");

  if (change.tool === "delete_reminder") {
    if (!isOwner) throw onlyOwner();
    // Ceo red ostaje zapisan, pa „Poništi“ može da ga vrati.
    const outcome = { kind: "reminder_delete" as const, title: row.title, details: describeRow(row, current), before: row, after: {} };
    if (isDry) return { ...outcome, reminderId: id };
    const { rowCount } = await client.query("DELETE FROM reminders r WHERE r.id = $1 AND to_jsonb(r) @> $2::jsonb", [id, JSON.stringify(expected)]);
    if (rowCount !== 1) throw changed();
    return outcome;
  }

  const { set, skipsNext } = change;
  const next: State = {};
  if (set.title !== undefined && set.title !== row.title) next.title = set.title;
  if (set.note !== undefined && set.note !== row.note) next.note = set.note;
  if (set.isPrivate !== undefined && set.isPrivate !== row.is_private) {
    if (!isOwner) throw onlyOwner();
    next.is_private = set.isPrivate;
  }
  let at = current;
  if (skipsNext) {
    const later = rule && nextReminder(rule, addDays(dayOf(current), 1), timeOf(current), now);
    if (!later) throw new ChangeError(rule ? "This is its last time, so there is nothing after it. Delete the reminder instead." : "This reminder does not repeat. Delete it instead.", "Nema sledećeg puta.");
    at = later;
  } else if (set.day || set.time || set.repeat) {
    const day = set.day ?? dayOf(current);
    // Nov datum bez novog pravila menja i dan ponavljanja, kao na ekranu.
    const repeat = set.repeat ? toRule(set.repeat, day) : rule && set.day ? toRule({ ...toRepeatChoice(rule), monthDay: null }, day) : rule;
    const plan = planReminder({ day, time: set.time ?? timeOf(current), repeat }, now);
    if ("error" in plan) throw new ChangeError("This time is in the past, or the repetition ends before it. Ask the user when to remind them.", plan.error);
    at = plan.at;
    if (repeat && JSON.stringify(repeat) !== JSON.stringify(rule)) Object.assign(next, toColumns(repeat));
  }
  if (at !== current) Object.assign(next, { remind_at: at, sent_at: null });
  const keys = Object.keys(next);
  if (keys.length === 0) throw same();
  const details = [next.title !== undefined && `ranije „${row.title}“`, describeRow({ ...row, ...next } as ReminderRow, at)].filter(Boolean).join(", ");
  const result = { kind: "reminder_edit" as const, title: String(next.title ?? row.title), details, reminderId: id, before: pick(row, keys) };
  if (isDry) return { ...result, after: next };
  const written = await setReminder(client, user, id, expected, next);
  if (!written) throw changed();
  return { ...result, after: pick(written, keys) };
}

function apply(client: PoolClient, user: User, change: Change, options: Options): Promise<Outcome> {
  switch (change.tool) {
    case "add_task": return addTask(client, user, change, options);
    case "edit_task":
      return change.repeat ? makeRepeating(client, user, change, options) : change.isFollowing ? changeAllFollowing(client, user, change, options) : changeTask(client, user, change, options);
    case "set_task_status": return changeTask(client, user, change, options);
    case "change_tasks": return changeTasks(client, user, change, options);
    case "stop_repeat": return stopRepeating(client, user, change, options);
    case "delete_task": return deleteTask(client, user, change, options);
    case "check_habit": return checkHabit(client, user, change, options);
    case "add_habit": return addHabit(client, user, change, options);
    case "edit_habit":
    case "manage_habit": return changeHabit(client, user, change, options);
    case "add_reminder": return addReminder(client, user, change, options);
    case "edit_reminder":
    case "delete_reminder": return changeReminder(client, user, change, options);
  }
}

// --- upis i evidencija ---

/** Stalna obaveza dobija termine odmah, da može da se otvori. Ako ne uspe, dobija ih pri sledećem čitanju plana. */
const fillSeries = () => ensureOccurrences().catch((error) => console.error("Stalna obaveza:", error));

const describe = ({ kind, title, details }: Pick<Outcome, "kind" | "title" | "details">, state: "done" | "ask") =>
  `${CHANGE_LABELS[kind][state]}${state === "done" ? ":" : ""} ${title}${details ? `, ${details}` : ""}`;

export type Made = { text: string; ref: PlannerRef | null; state: "done" | "pending" };

/** Radi izmenu, ili je samo pripremi kad mora da se potvrdi. Baca `ChangeError` kad ne može. */
export async function makeChange(user: User, change: Change, { questionId, today, mustConfirm }: { questionId: string; today: Day; mustConfirm: boolean }): Promise<Made> {
  const now = await getNow();
  const outcome = await transaction(async (client) => {
    // Pitanje je u međuvremenu moglo da bude obrisano zajedno sa chatom.
    const { rowCount } = await client.query("SELECT 1 FROM chat_messages WHERE id = $1 FOR KEY SHARE", [questionId]);
    if (rowCount !== 1) throw new ChangeError("This chat no longer exists, so nothing was changed.", GONE);
    const { rowCount: repeated } = await client.query(
      "SELECT 1 FROM rajka_changes WHERE question_id = $1 AND user_id = $2 AND request = $3::jsonb AND state IN ('done', 'pending')",
      [questionId, user.id, JSON.stringify(change)],
    );
    if (repeated) throw new ChangeError("This was already done for this message, so it was not repeated.", CHANGED);
    const result = await apply(client, user, change, { today, now, isDry: mustConfirm });
    await client.query(
      `INSERT INTO rajka_changes (user_id, question_id, kind, item_id, series_id, habit_id, title, details, request, before, after, state, reminder_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        user.id, questionId, result.kind, result.itemId ?? null, result.seriesId ?? null, result.habitId ?? null, result.title, result.details,
        JSON.stringify(change), JSON.stringify(result.before), JSON.stringify(result.after), mustConfirm ? "pending" : "done",
        result.reminderId ?? null,
      ],
    );
    return result;
  });
  if (outcome.seriesId) await fillSeries();
  const itemId = outcome.itemId ?? (outcome.seriesId && (await firstOf(outcome.seriesId)));
  return {
    text: describe(outcome, mustConfirm ? "ask" : "done"),
    state: mustConfirm ? "pending" : "done",
    ref: outcome.habitId ? { kind: "habit", id: outcome.habitId, name: outcome.title } : outcome.reminderId ? { kind: "reminder", id: outcome.reminderId, name: outcome.title } : itemId ? { kind: "task", id: itemId, name: outcome.title } : null,
  };
}

const FIRST_OF_SERIES = "(SELECT i.id FROM items i WHERE i.series_id = c.series_id ORDER BY i.occurrence_date LIMIT 1)";
async function firstOf(seriesId: string): Promise<string | null> {
  const { rows } = await db().query<{ id: string }>("SELECT id FROM items WHERE series_id = $1 ORDER BY occurrence_date LIMIT 1", [seriesId]);
  return rows[0]?.id ?? null;
}

type Stored = { id: string; questionId: string; kind: ChangeKind; title: string; details: string; state: ChangeState; itemId: string | null; habitId: string | null; reminderId: string | null };
const STORED = `SELECT c.id, c.question_id AS "questionId", c.kind, c.title, c.details, c.state, coalesce(c.item_id, ${FIRST_OF_SERIES}) AS "itemId", c.habit_id AS "habitId", c.reminder_id AS "reminderId" FROM rajka_changes c`;
const toNote = ({ id, kind, title, details, state, itemId, habitId, reminderId }: Stored): ChangeNote => ({
  id, kind, title, details, state,
  ref: itemId ? { kind: "task", id: itemId, name: title } : habitId ? { kind: "habit", id: habitId, name: title } : reminderId ? { kind: "reminder", id: reminderId, name: title } : null,
});

/** Šta je promenjeno zbog kog pitanja u ovom chatu, samo za nalog koji je pitao. */
export async function getChanges(user: User, chatId: string): Promise<Map<string, ChangeNote[]>> {
  const { rows } = await db().query<Stored>(`${STORED} JOIN chat_messages m ON m.id = c.question_id WHERE m.chat_id = $2 AND c.user_id = $1 ORDER BY c.id`, [user.id, chatId]);
  const groups = Map.groupBy(rows, ({ questionId }) => questionId);
  return new Map([...groups].map(([id, changes]) => [id, changes.map(toNote)]));
}

/** Šta je na isto pitanje već urađeno ili čeka potvrdu, da nov odgovor to ne ponovi. */
export async function getLiveChanges(user: User, questionIds: string[]): Promise<{ text: string; ref: PlannerRef | null }[]> {
  const { rows } = await db().query<Stored>(`${STORED} WHERE c.question_id = ANY($2::bigint[]) AND c.user_id = $1 AND c.state IN ('done', 'pending') ORDER BY c.id`, [user.id, questionIds]);
  return rows.map((row) => ({ text: `${describe(row, row.state === "done" ? "done" : "ask")}${row.state === "pending" ? " (waits for the user's tap under the answer)" : ""}`, ref: toNote(row).ref }));
}

type Row = { kind: ChangeKind; item_id: string | null; series_id: string | null; habit_id: string | null; reminder_id: string | null; request: Change; before: State; after: State };

/** Izmena koja čeka jedan od dva dodira. Dva istovremena dodira idu jedan za drugim. */
async function takeChange(client: PoolClient, user: User, id: string, state: ChangeState): Promise<Row> {
  const { rows } = await client.query<Row>(
    "SELECT kind, item_id, series_id, habit_id, reminder_id, request, before, after FROM rajka_changes WHERE id = $2 AND user_id = $1 AND state = $3 FOR UPDATE",
    [user.id, id, state],
  );
  if (rows.length === 0) throw new ChangeError("Not available.", "Ova izmena više nije dostupna. Osveži stranu.");
  return rows[0];
}
const setState = (client: PoolClient, id: string, state: ChangeState) => client.query("UPDATE rajka_changes SET state = $2 WHERE id = $1", [id, state]);

async function undoAdded(client: PoolClient, user: User, { item_id, series_id, after }: Row) {
  if (series_id) {
    const { rowCount } = await client.query("SELECT 1 FROM series s WHERE s.id = $2 AND s.owner_id = $1 AND to_jsonb(s) @> $3::jsonb FOR UPDATE", [user.id, series_id, JSON.stringify(after)]);
    if (rowCount !== 1) throw changed();
    // Već završeni termini ostaju, kao i kad se ponavljanje prekine rukom.
    await client.query("DELETE FROM items WHERE series_id = $1 AND status = 'open'", [series_id]);
    await client.query("DELETE FROM series WHERE id = $1", [series_id]);
  } else if (item_id) {
    // Kad je u međuvremenu obrisana, nema šta da se vraća.
    const { rowCount } = await client.query("DELETE FROM items i WHERE i.id = $2 AND i.owner_id = $1 AND to_jsonb(i) @> $3::jsonb", [user.id, item_id, JSON.stringify(after)]);
    if (rowCount !== 1) throw changed();
  }
}

async function undoHabit(client: PoolClient, user: User, { kind, habit_id, before, after }: Row) {
  if (!habit_id) {
    if (kind === "habit_add") return;
    throw new ChangeError("Gone.", "Ova navika više ne postoji.");
  }
  const { rowCount } = await client.query("SELECT 1 FROM habits WHERE id = $1 AND owner_id = $2 FOR UPDATE", [habit_id, user.id]);
  if (rowCount !== 1) throw new ChangeError("Gone.", "Ova navika više ne postoji.");
  if (kind === "check" || kind === "uncheck") {
    await setHabitDay(client, habit_id, String(before.day), before.isDone === true);
  } else if (kind === "habit_add") {
    // Navika koja je već štiklirana ima istoriju, pa se ne briše ovako.
    const { rowCount: deleted } = await client.query(
      "DELETE FROM habits h WHERE h.id = $1 AND to_jsonb(h) @> $2::jsonb AND NOT EXISTS (SELECT 1 FROM habit_logs l WHERE l.habit_id = h.id)",
      [habit_id, JSON.stringify(after)],
    );
    if (deleted !== 1) throw changed();
  } else if (!(await setHabit(client, user, habit_id, after, before))) throw changed();
}

async function undoReminder(client: PoolClient, user: User, changeId: string, { kind, reminder_id, before, after }: Row) {
  if (kind === "reminder_delete") {
    await client.query("INSERT INTO reminders OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_record(NULL::reminders, $1::jsonb)", [JSON.stringify(before)]);
    await client.query("UPDATE rajka_changes SET reminder_id = $2 WHERE id = $1", [changeId, before.id]);
  } else if (kind === "reminder_add") {
    // Kad je u međuvremenu obrisan, nema šta da se vraća.
    if (!reminder_id) return;
    const { rowCount } = await client.query("DELETE FROM reminders r WHERE r.id = $2 AND r.owner_id = $1 AND to_jsonb(r) @> $3::jsonb", [user.id, reminder_id, JSON.stringify(after)]);
    if (rowCount !== 1) throw changed();
  } else {
    if (!reminder_id) throw noReminder();
    if (!(await setReminder(client, user, reminder_id, after, before))) throw changed();
  }
}

/** Vraća ono što je pisalo pre izmene, ali samo ako to u međuvremenu niko nije menjao. */
export async function undoChange(user: User, id: string): Promise<void> {
  await transaction(async (client) => {
    const row = await takeChange(client, user, id, "done");
    const { kind, request, item_id, before, after } = row;
    if (!canUndo(kind)) throw new ChangeError("Final.", "Trajno obrisano ne može da se vrati.");
    if (request.tool === "add_task") await undoAdded(client, user, row);
    else if (request.tool === "add_reminder" || request.tool === "edit_reminder" || request.tool === "delete_reminder") await undoReminder(client, user, id, row);
    else if (request.tool === "check_habit" || request.tool === "add_habit" || request.tool === "edit_habit" || request.tool === "manage_habit") await undoHabit(client, user, row);
    else if (isRows(before) && isRows(after)) await restoreRows(client, user, before, after);
    else {
      if (!item_id) throw missing();
      if (!(await setItem(client, user, item_id, after, before))) throw changed();
    }
    await setState(client, id, "undone");
  });
  await fillSeries();
}

export const confirmChange = async (user: User, id: string, today: Day): Promise<void> => {
  const now = await getNow();
  const outcome = await transaction(async (client) => {
    const { request, before } = await takeChange(client, user, id, "pending");
    // Dok je čekala potvrdu, obaveza je mogla da se promeni, pa se proverava da li još piše ono što je bilo.
    const result = await apply(client, user, request, { today, now, expected: Object.keys(before).length > 0 ? before : undefined });
    await client.query(
      `UPDATE rajka_changes SET state = 'done', item_id = $2, series_id = $3, habit_id = $4, title = $5, details = $6, before = $7, after = $8, reminder_id = $9 WHERE id = $1`,
      [id, result.itemId ?? null, result.seriesId ?? null, result.habitId ?? null, result.title, result.details, JSON.stringify(result.before), JSON.stringify(result.after), result.reminderId ?? null],
    );
    return result;
  });
  if (outcome.seriesId) await fillSeries();
};

export const cancelChange = (user: User, id: string): Promise<void> =>
  transaction(async (client) => {
    await takeChange(client, user, id, "pending");
    await setState(client, id, "cancelled");
  });
