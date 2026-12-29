import * as z from "zod";
import { addDays, endOfMonth, formatDay, formatShortDay, formatWeek, isValidDay, startOfWeek, weekday, type Day } from "./day.ts";
import { describeSchedule } from "./habit-schedule.ts";
import { GENERAL_WORDS } from "./planner-refs.ts";
import { plainText } from "./quick-entry.ts";
import { dayOf, timeOf } from "./reminder.ts";
import { describeRule } from "./repeat.ts";
import type { Habit, Item, Reminder } from "./types";

// Alati kojima Rajka gleda obaveze, navike, podsetnike, ostale razgovore i poslove u pozadini: šta može da traži, provera onoga što je model popunio i tekst koji dobija nazad.

export const PLANNER_TOOLS = ["tasks", "overview", "habits", "reminders", "chats", "search_chats", "read_chat", "jobs"] as const;
export type PlannerTool = (typeof PLANNER_TOOLS)[number];
/** Alati za ostale kanale i chatove. */
export const TALK_TOOLS: PlannerTool[] = ["chats", "search_chats", "read_chat"];
export const isTalkTool = (tool: unknown) => TALK_TOOLS.some((name) => name === tool);
/** Seća se ranijeg razgovora ili posla, umesto da gleda obaveze. */
export const isRecall = (tool: unknown) => isTalkTool(tool) || tool === "jobs";

const DATES = ["planned", "finished", "undated"] as const;
const STATUSES = ["any", "open", "done", "dropped"] as const;
const GROUPS = ["none", "area", "day", "week", "month"] as const;
/** Umesto imena oblasti: obaveze koje je nemaju. */
export const WITHOUT_AREA = "(none)";
/** Najviše obaveza u jednom rezultatu. */
export const MAX_TASKS = 50;

/** Popunjen i proveren obrazac. null u periodu je bez granice, a prazna oblast znači sve. */
export type Lookup = {
  tool: PlannerTool;
  text: string;
  date: (typeof DATES)[number];
  from: Day | null;
  to: Day | null;
  status: (typeof STATUSES)[number];
  area: string;
  group: (typeof GROUPS)[number];
  /** Ime ili oznaka razgovora. */
  chat: string;
};

// --- opis za model ---

const fields = (areas: string[]) => ({
  text: z.string().describe("Words that must all be in the name, note or message. Only when the user looks for something particular, otherwise empty. Serbian words change their endings, so write only the unchanging beginning: \"ponud\" for ponuda, ponudu, ponude."),
  date: z.enum(DATES).describe("What from and to apply to: \"planned\" is the day the task is planned for, \"finished\" the day it was finished (use it for what the user did in a period), \"undated\" only tasks without a date."),
  from: z.string().describe("First day, YYYY-MM-DD, or empty for no limit."),
  to: z.string().describe("Last day, YYYY-MM-DD, or empty for no limit."),
  status: z.enum(STATUSES).describe("\"dropped\" is what the user gave up on."),
  area: z.enum(["", WITHOUT_AREA, ...areas]).describe("Only when the user names the area in the message: its exact name. Otherwise empty, which covers every area. Never guess it."),
  group: z.enum(GROUPS).describe("How to split the counts."),
  chat: z.string().describe('The channel or chat: its name, or its label from the results, for example "C2". Empty for all of them.'),
});

type Field = keyof ReturnType<typeof fields>;
const TOOLS: Record<PlannerTool, { about: string; fields: Field[] }> = {
  tasks: {
    about: `The list of tasks and decisions, at most ${MAX_TASKS}, with the total number. For what is planned, late, finished or written down. For late tasks use status "open" and "to" yesterday.`,
    fields: ["text", "date", "from", "to", "status", "area"],
  },
  overview: {
    about: "Only counts for a period: finished, still open, late and dropped tasks, in total or by area, day, week or month. For how much, how often, comparisons and long periods.",
    fields: ["from", "to", "area", "group"],
  },
  habits: {
    about: "The user's habits: how often each one is planned and done in a period, which days were missed and when it was last done. Without dates it covers the last four weeks.",
    fields: ["text", "from", "to"],
  },
  reminders: {
    about: "All reminders, separate ones and those of tasks. Without dates the upcoming ones; for past ones give the period.",
    fields: ["text", "from", "to"],
  },
  chats: {
    about: "The list of the user's channels and chats, newest first. With `text` only those with that word in the name.",
    fields: ["text", "from", "to"],
  },
  search_chats: {
    about: "Searches the messages in all channels and chats, or in one, and what you remember about the user. `text` is required: one to three words that must be there.",
    fields: ["text", "chat", "from", "to"],
  },
  read_chat: {
    about: "Reads one channel or chat: your notes about it and its messages, the latest ones or those from a period. `chat` is required.",
    fields: ["chat", "from", "to"],
  },
  jobs: {
    about: "Background jobs from this conversation: what each one had to do, its state and its result. With `text` only those with that word in the title. In the conversation you see only your short summary of a finished job, while the user sees its whole result: look here whenever they ask about something from it.",
    fields: ["text"],
  },
};

/** Samo polja koja neki od ponuđenih alata koristi. */
const fieldsOf = (tools: PlannerTool[], areas: string[]) =>
  Object.fromEntries(Object.entries(fields(areas)).filter(([name]) => tools.some((tool) => TOOLS[tool].fields.includes(name as Field))));

const shapeOf = (tool: PlannerTool, areas: string[]) => {
  const all = fields(areas);
  return z.object(Object.fromEntries(TOOLS[tool].fields.map((name) => [name, all[name]])));
};

export function toFunction(name: string, about: string, shape: z.ZodType) {
  const { type, properties, required, additionalProperties } = z.toJSONSchema(shape);
  return { type: "function", name, description: about, parameters: { type, properties, required, additionalProperties } };
}

function describeGroup(tools: PlannerTool[], canChange: boolean, canDelegate: boolean): string {
  const seen = [
    tools.some((tool) => !isRecall(tool)) && "the user's tasks, habits and reminders",
    tools.some(isTalkTool) && "the user's channels and chats",
    tools.includes("jobs") && "the background jobs from this conversation",
  ].filter(Boolean);
  return [
    seen.length > 0 && `Look into ${seen.join(", and into ")}.`,
    canChange ? "Tasks, habits and reminders can also be changed when the user asks for it." : "Nothing can be changed.",
    canDelegate && "Bigger work can be handed out to background jobs.",
  ].filter(Boolean).join(" ");
}

type ToolFunction = ReturnType<typeof toFunction>;
/** Alati u obliku koji prima OpenAI. Preko pretplate prolaze samo kad su u zajedničkoj grupi. `changes` su alati za izmene, kad su dozvoljene, a `delegate` podela na poslove. */
export const toFunctions = (tools: PlannerTool[], areas: string[], changes: ToolFunction[] = [], delegate: ToolFunction | null = null) => ({
  type: "namespace",
  name: "planner",
  description: describeGroup(tools, changes.length > 0, delegate !== null),
  tools: [...tools.map((name) => toFunction(name, TOOLS[name].about, shapeOf(name, areas))), ...changes, ...(delegate ? [delegate] : [])],
});

/** Isto u jednom obrascu, za modele koji pre odgovora vraćaju JSON. */
export const lookupSchema = (tools: PlannerTool[], areas: string[], change: z.ZodType | null = null, job: z.ZodType | null = null, docs: z.ZodType | null = null) =>
  z.toJSONSchema(
    z.object({
      ...(tools.length > 0 && { lookups: z.array(z.object({ tool: z.enum(tools), ...fieldsOf(tools, areas) })) }),
      ...(change && { changes: z.array(change) }),
      ...(docs && { docs: z.array(docs) }),
      ...(job && { jobs: z.array(job) }),
      more: z.boolean(),
    }),
  );

export const describeTools = (tools: PlannerTool[]) =>
  tools.map((tool) => `- ${tool} (${TOOLS[tool].fields.join(", ")}): ${TOOLS[tool].about}`).join("\n");

export const describeFields = (tools: PlannerTool[], areas: string[]) =>
  Object.entries(fieldsOf(tools, areas)).map(([name, field]) => `- ${name}: ${field.description}`).join("\n");

/** Model lako pogreši šta je „ova nedelja“, pa su periodi izračunati. */
export function describeCalendar(today: Day): string {
  const monday = startOfWeek(today);
  const week = (offset: number) => `${addDays(monday, offset)} to ${addDays(monday, offset + 6)}`;
  return `Today is ${today} (${formatDay(today)}). Weeks go from Monday to Sunday: last week ${week(-7)}, this week ${week(0)}, next week ${week(7)}. This month: ${today.slice(0, 7)}-01 to ${endOfMonth(today)}.`;
}

// --- provera ---

const readDay = (value: string): Day | null | undefined =>
  value === "" ? null : isValidDay(value) && value >= "2000-01-01" && value <= "2100-12-31" ? value : undefined;

/** Obrazac kako ga je model popunio. Greška je na engleskom, jer je čita model i pokušava ponovo. */
export function readLookup(tool: unknown, input: unknown, tools: PlannerTool[], areas: string[]): { lookup: Lookup } | { error: string } {
  const known = tools.find((name) => name === tool);
  if (!known) return { error: `There is no tool "${String(tool)}". Use: ${tools.join(", ")}.` };
  if (typeof input !== "object" || input === null) return { error: "The fields of the tool could not be read. Fill them in again." };
  const given = input as Record<string, unknown>;
  // Šta alat ne koristi, ne sme ni da ga pokvari.
  const read = (name: Field) => (TOOLS[known].fields.includes(name) && typeof given[name] === "string" ? given[name].trim() : "");
  const pick = <T extends string>(name: Field, values: readonly T[]) => values.find((value) => value === (read(name) || values[0]));

  const [date, status, group] = [pick("date", DATES), pick("status", STATUSES), pick("group", GROUPS)];
  if (!date) return { error: `"date" must be one of: ${DATES.join(", ")}.` };
  if (!status) return { error: `"status" must be one of: ${STATUSES.join(", ")}.` };
  if (!group) return { error: `"group" must be one of: ${GROUPS.join(", ")}.` };
  const [from, to] = [readDay(read("from")), readDay(read("to"))];
  if (from === undefined || to === undefined) return { error: '"from" and "to" must be real dates in the form YYYY-MM-DD, or empty.' };
  const area = ["", WITHOUT_AREA, ...areas].find((name) => name.toLowerCase() === read("area").toLowerCase());
  if (area === undefined) return { error: `There is no area "${read("area")}". The areas are: ${areas.join(", ") || "none"}.` };

  if (known === "search_chats" && !read("text")) return { error: '"text" is required here. Without a word to look for, use read_chat or chats.' };
  if (known === "read_chat" && !read("chat")) return { error: '"chat" is required here: the name or the label of the channel or chat.' };

  const isUndated = date === "undated";
  // Obrnuto upisan period se čita kao da je upisan pravim redom.
  const [first, last] = from && to && from > to ? [to, from] : [from, to];
  return {
    lookup: {
      tool: known, text: read("text").slice(0, 100), date, group, area, chat: read("chat").slice(0, 100),
      from: isUndated ? null : first, to: isUndated ? null : last,
      status: date === "finished" ? "done" : status,
    },
  };
}

/** Početak reči koji ostaje isti u padežima: „kuća“ -> „kuc“, „posao“ -> „posa“ i „posl“. */
const stems = (word: string) =>
  word.length <= 3 ? [word] : word.endsWith("ao") ? [word.slice(0, -1), `${word.slice(0, -2)}l`] : [word.slice(0, -1)];

/** Da li je oblast pomenuta u pitanju, u bilo kom padežu. */
export function isNamed(area: string, question: string): boolean {
  const words = plainText(question).split(/[^\p{L}\p{N}]+/u);
  const names = area === WITHOUT_AREA ? ["oblast"] : plainText(area).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2);
  return names.length === 0 || names.some((name) => stems(name).some((stem) => words.some((word) => word.startsWith(stem))));
}

/**
 * Izbacuje ono što je model dodao, a korisnik nije tražio. Nemotron je na „koje obaveze imam za danas“ sam birao oblast,
 * pa je rezultat bio prazan. Bez tog filtera rezultat je širi, ali uvek tačan.
 */
export function fitToQuestion(lookup: Lookup, question: string): { lookup: Lookup; ignored: { area: string; text: string } } {
  const area = lookup.area && !isNamed(lookup.area, question) ? lookup.area : "";
  const words = lookup.text.split(/\s+/).filter(Boolean);
  const kept = words.filter((word) => !GENERAL_WORDS.test(plainText(word)));
  return {
    lookup: { ...lookup, area: area ? "" : lookup.area, text: kept.join(" ") },
    ignored: { area, text: words.filter((word) => !kept.includes(word)).join(" ") },
  };
}

/** Obrazac kako ga je model popunio, bez praznih polja: tasks(area: "Lično", from: "2026-12-26") */
export function printCall(tool: unknown, input: unknown): string {
  const given = Object.entries(typeof input === "object" && input !== null ? input : {}).filter(([name, value]) => name !== "tool" && value !== "" && !(Array.isArray(value) && value.length === 0));
  return `${String(tool)}(${given.map(([name, value]) => `${name}: ${JSON.stringify(value)}`).join(", ")})`.slice(0, 500);
}

// --- šta piše ispod odgovora ---

const STATUS_NAMES = { any: "", open: "otvorene", done: "završene", dropped: "otkazane" };
const GROUP_NAMES = { none: "", area: "po oblastima", day: "po danima", week: "po nedeljama", month: "po mesecima" };

function formatPeriod(from: Day | null, to: Day | null, today: Day): string {
  const short = (day: Day) => formatShortDay(day, today).split(", ")[1];
  if (from && from === to) return from === today ? "danas" : short(from);
  if (from && to) return weekday(from) === 1 && addDays(from, 6) === to ? formatWeek(from, today) : `${short(from)} – ${short(to)}`;
  return from ? `od ${short(from)}` : to ? `do ${short(to)}` : "";
}

/** „Obaveze: otvorene, 21–27. decembar, Posao“ */
export function nameLookup({ tool, text, date, from, to, status, area, group, chat }: Lookup, today: Day): string {
  const details = [
    tool === "read_chat" ? `„${chat}“` : chat && `u „${chat}“`,
    tool === "tasks" && STATUS_NAMES[status],
    date === "undated" ? "bez datuma" : formatPeriod(from, to, today),
    area === WITHOUT_AREA ? "bez oblasti" : area,
    tool === "overview" && GROUP_NAMES[group],
    text && `„${text}“`,
  ].filter(Boolean);
  const name = { tasks: "Obaveze", overview: "Pregled obaveza", habits: "Navike", reminders: "Podsetnici", chats: "Razgovori", search_chats: "Traženo u chatovima", read_chat: "Pročitano", jobs: "Poslovi" }[tool];
  return details.length > 0 ? `${name}: ${details.join(", ")}` : name;
}

// --- rezultat za model ---

export type FoundTask = Item & {
  /** Dan pod kojim se vidi u aplikaciji. */
  day: Day | null;
  finishedOn: Day | null;
  /** Još toliko termina iste stalne obaveze. */
  more: number;
  /** Ova i ti ostali termini. */
  ids: string[];
};

const withDay = (day: Day) => `${day} (${formatDay(day).split(",")[0]})`;
const oneLine = (text: string, max: number) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
};

/** Kratka oznaka ispred naziva, po kojoj model kaže šta da se menja. Bez nje izmene nisu dozvoljene. */
type LabelOf = (kind: "task" | "habit" | "reminder", id: string, name: string) => string;

/** Kad je nađeno malo, beleške idu skoro cele. */
const noteLimit = (count: number) => (count <= 5 ? 1000 : 150);

export function describeTasks(tasks: FoundTask[], total: number, userId: string, today: Day, labelOf?: LabelOf): string {
  if (tasks.length === 0) return "No matching tasks.";
  const lines = tasks.map((task) => {
    const { id, title, kind, status, day, dueTime, endTime, finishedOn, more, areaName, isPrivate, ownerId, ownerName, closedById, closedByName, note, remindAt } = task;
    return [
      `- ${labelOf ? `[${labelOf("task", id, title)}] ` : ""}${oneLine(title, 300)}`,
      kind === "decision" && "a decision, not a task",
      day ? `planned for ${withDay(day)}${dueTime ? ` at ${dueTime}${endTime ? `-${endTime}` : ""}` : ""}` : "no date",
      status === "open" ? (day && day < today ? "open, LATE" : "open")
        : status === "done" ? `finished on ${withDay(finishedOn!)}${closedById && closedById !== userId ? ` by ${closedByName}` : ""}`
        : "dropped",
      more > 0 && `repeats: this is the first date, and ${more} more of the same task ${more === 1 ? "is" : "are"} included in the total`,
      remindAt && status === "open" && `reminder ${withDay(dayOf(remindAt))} at ${timeOf(remindAt)}`,
      areaName && `area ${areaName}`,
      !isPrivate && `shared${ownerId === userId ? "" : `, added by ${ownerName}`}`,
      note && `note: ${oneLine(note, noteLimit(tasks.length))}`,
    ].filter(Boolean).join(" | ");
  });
  const listed = tasks.reduce((sum, { more }) => sum + 1 + more, 0);
  const rest = listed < total ? ` Only the first ${listed} are below. Use a shorter period, an area or a word to see others, or overview for counts.` : "";
  // Bez ovoga je Nemotron ponovljene termine predstavio kao druge obaveze čiji naziv ne vidi.
  const all = !rest && listed > tasks.length ? ` They are dates of ${tasks.length} different tasks, all listed below.` : "";
  return `${total} ${total === 1 ? "task" : "tasks"} found.${rest}${all}\n${lines.join("\n")}`;
}

const MAX_REMINDERS = 50;

/** Stalna obaveza i podsetnik koji se ponavlja su tu jednom, sa sledećim vremenom. */
export function describeReminders(reminders: Reminder[], userId: string, today: Day, labelOf?: LabelOf): string {
  if (reminders.length === 0) return "No matching reminders.";
  const lines = reminders.slice(0, MAX_REMINDERS).map(({ id, itemId, seriesId, title, note, remindAt, repeat, isPrivate, ownerId, ownerName }) =>
    [
      `- ${labelOf ? `[${itemId ? labelOf("task", itemId, title) : labelOf("reminder", id, title)}] ` : ""}${oneLine(title, 300)}`,
      `${withDay(dayOf(remindAt))} at ${timeOf(remindAt)}`,
      repeat && `repeats: ${describeRule(repeat, today).toLowerCase()}, this is the next time`,
      itemId ? `reminder of a ${seriesId ? "repeating " : ""}task` : "separate reminder",
      !isPrivate && `shared${ownerId === userId ? "" : `, added by ${ownerName}`}`,
      note && `text: ${oneLine(note, 150)}`,
    ].filter(Boolean).join(" | "),
  );
  return `${reminders.length} ${reminders.length === 1 ? "reminder" : "reminders"} found.${reminders.length > MAX_REMINDERS ? ` Only the first ${MAX_REMINDERS} are below.` : ""}\n${lines.join("\n")}`;
}

export type OverviewRow = { name: string | null; finished: number; open: number; late: number; dropped: number };

export function describeOverview(rows: OverviewRow[], group: Lookup["group"]): string {
  if (rows.length === 0) return "No tasks in this period.";
  const lines = rows.map(({ name, finished, open, late, dropped }) => {
    const label = group === "none" ? "Total" : (name ?? (group === "area" ? "without an area" : "without a date"));
    return `- ${group === "week" && name ? `week from ${name}` : label}: ${finished} finished, ${open} open${late > 0 ? ` (${late} of them late)` : ""}, ${dropped} dropped`;
  });
  return `Finished tasks are counted on the day they were finished, the others on the day they are planned for.\n${lines.join("\n")}`;
}

const MAX_MISSED = 10;
/** Duži period se za naviku sa nedeljnim ciljem ne ispisuje po nedeljama. */
const MAX_WEEKS = 13;

function describeHabit(habit: Habit, from: Day, to: Day, today: Day, labelOf?: LabelOf): string {
  const done = habit.days.filter((day) => day >= from && day <= to);
  const last = habit.days.at(-1);
  const parts = [`- ${labelOf ? `[${labelOf("habit", habit.id, habit.name)}] ` : ""}${oneLine(habit.name, 100)}`, `${describeSchedule(habit).toLowerCase()}, since ${habit.startedOn}`];
  const start = from > habit.startedOn ? from : habit.startedOn;
  const end = to < today ? to : today;
  if (habit.schedule === "weekly_count") {
    parts.push(`done ${done.length} times`);
    const target = habit.weeklyTarget ?? 1;
    const weeks: string[] = [];
    let reached = 0;
    let whole = 0;
    for (let monday = startOfWeek(start); monday <= end; monday = addDays(monday, 7)) {
      const count = done.filter((day) => day >= monday && day <= addDays(monday, 6)).length;
      // Nedelja koja nije cela u periodu, ili još traje, ne može da se oceni.
      const isWhole = monday >= start && addDays(monday, 6) <= to && addDays(monday, 6) < today;
      if (isWhole) whole += 1;
      if (isWhole && count >= target) reached += 1;
      weeks.push(`${monday}: ${count}/${target}${isWhole ? "" : " (not a whole week)"}`);
    }
    if (whole > 0) parts.push(`goal reached in ${reached} of ${whole} whole weeks`);
    if (weeks.length > 0 && weeks.length <= MAX_WEEKS) parts.push(`by week: ${weeks.join(", ")}`);
  } else {
    const planned: Day[] = [];
    for (let day = start; day <= end; day = addDays(day, 1)) {
      const isPlanned = habit.schedule === "daily" || Boolean(habit.weekdays?.includes(weekday(day)));
      // Današnji dan još traje, pa neurađeno danas nije propušteno.
      if (isPlanned && (day !== today || habit.days.includes(day))) planned.push(day);
    }
    const missed = planned.filter((day) => !habit.days.includes(day));
    const extra = done.length - (planned.length - missed.length);
    parts.push(planned.length > 0 ? `done on ${planned.length - missed.length} of ${planned.length} planned days` : "no planned days in this period");
    if (extra > 0) parts.push(`and on ${extra} other days`);
    if (missed.length > 0) parts.push(`${missed.length > MAX_MISSED ? `last ${MAX_MISSED} missed` : "missed"}: ${missed.slice(-MAX_MISSED).join(", ")}`);
  }
  if (today >= from && today <= to) parts.push(habit.days.includes(today) ? "done today" : "not done today yet");
  parts.push(last ? `last done ${withDay(last)}` : "not done in the last half a year");
  return parts.join(" | ");
}

export const habitPeriod = ({ from, to }: Pick<Lookup, "from" | "to">, today: Day): { from: Day; to: Day } => {
  const last = to ?? today;
  return { from: from ?? addDays(startOfWeek(last), -21), to: last };
};

export function describeHabits(habits: Habit[], from: Day, to: Day, today: Day, labelOf?: LabelOf): string {
  if (habits.length === 0) return "No matching habits.";
  return `Period: ${from} to ${to}.\n${habits.map((habit) => describeHabit(habit, from, to, today, labelOf)).join("\n")}`;
}
