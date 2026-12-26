import * as z from "zod";
import { addDays, calendarDate, formatShortDay, logicalDay, PAST_DAYS, type Day, type Time } from "./day.ts";
import { historyStart } from "./habit-schedule.ts";
import type { PlannerRef } from "./planner-refs.ts";
import { isNamed, toFunction } from "./planner-tools.ts";
import { plainText } from "./quick-entry.ts";
import { describeRule, firstOccurrence, toRule, type RepeatRule } from "./repeat.ts";
import type { Area, ItemInput } from "./types";
import { checkItem, isDay, isTime, MAX_NOTE, MAX_TITLE } from "./validation.ts";

// Alati kojima Rajka menja obaveze i navike: obrazac za model, provera popunjenog i opis onoga što se menja.
// Ovde se ništa ne upisuje, to radi `changes.ts`.

export const CHANGE_TOOLS = ["add_task", "edit_task", "set_task_status", "check_habit"] as const;
export type ChangeTool = (typeof CHANGE_TOOLS)[number];
export const isChangeTool = (tool: unknown): tool is ChangeTool => CHANGE_TOOLS.some((name) => name === tool);

/** Koliko izmena najviše za jedan odgovor. */
export const MAX_CHANGES = 10;

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const REPEATS = ["none", "daily", "workdays", "weekly", "monthly", "days"] as const;
/** U izmeni: skloni ono što sada piše. Prazno polje znači da ostaje kako jeste. */
const REMOVE = "remove";

// --- opis za model ---

const fields = (areas: string[]) => ({
  task: z.string().describe('The label of the task from the lookup results, for example "T3". Never guess it.'),
  habit: z.string().describe('The label of the habit from the lookup results, for example "H1". Never guess it.'),
  title: z.string().describe("add_task: a short name in the user's words, without the day, time and area, starting with a capital letter, in Serbian Latin script. edit_task: the new name, or empty to keep it."),
  kind: z.enum(["task", "decision"]).describe('"decision" only when the user calls it a decision (odluka).'),
  day: z.string().describe(`YYYY-MM-DD. add_task: the day, or empty if the user named none; for a repeating task the first day. edit_task: the new day, empty to keep it, "${REMOVE}" to remove the date. set_task_status and check_habit: the day it was done, or empty for today.`),
  time: z.string().describe(`HH:MM, 24 hours. Empty if the user named none. edit_task: empty to keep it, "${REMOVE}" to remove it.`),
  end_time: z.string().describe(`HH:MM, only if the user said when it ends. edit_task: empty to keep the length, "${REMOVE}" to remove it.`),
  area: z.enum(["", REMOVE, ...areas]).describe(`Only when the user names the area: its exact name. Otherwise empty. edit_task: "${REMOVE}" to remove it.`),
  note: z.string().describe("Details that the user wants written in the note. edit_task adds them below the present note. Otherwise empty."),
  visibility: z.enum(["default", "private", "shared"]).describe('Other than "default" only when the user says who may see the task.'),
  repeat: z.enum(REPEATS).describe('"weekly" is on the weekday of `day`, "monthly" on its day of the month, "days" on the chosen `weekdays`.'),
  weekdays: z.array(z.enum(DAYS)).describe('Only with repeat "days", otherwise an empty list.'),
  until: z.string().describe("The last day of a repeating task, YYYY-MM-DD, or empty."),
  status: z.enum(["done", "open"]).describe('"done" finishes the task or checks off the habit, "open" returns it.'),
});
type Field = keyof ReturnType<typeof fields>;

const TOOLS: Record<ChangeTool, { about: string; fields: Field[] }> = {
  add_task: {
    about: "Adds one task or decision, also a repeating one. For several tasks call it once for each.",
    fields: ["title", "kind", "day", "time", "end_time", "area", "note", "visibility", "repeat", "weekdays", "until"],
  },
  edit_task: {
    about: "Moves one task to another day or time, or changes its name or area, or adds to its note. Fill in only what changes. Of a repeating task it changes only that one date.",
    fields: ["task", "title", "day", "time", "end_time", "area", "note"],
  },
  set_task_status: {
    about: `Finishes a task, also for one of the last ${PAST_DAYS} days, or returns a finished or dropped one to the plan.`,
    fields: ["task", "status", "day"],
  },
  check_habit: {
    about: "Checks off a habit for one day, or takes the check back. For several days call it once for each.",
    fields: ["habit", "status", "day"],
  },
};

export const changeFunctions = (areas: string[]) => {
  const all = fields(areas);
  return CHANGE_TOOLS.map((tool) => toFunction(tool, TOOLS[tool].about, z.object(Object.fromEntries(TOOLS[tool].fields.map((name) => [name, all[name]])))));
};

/** Isto u jednom obrascu, za modele koji pre odgovora vraćaju JSON. */
export const changeShape = (areas: string[]) => z.object({ tool: z.enum(CHANGE_TOOLS), ...fields(areas) });

export const describeChangeTools = () => CHANGE_TOOLS.map((tool) => `- ${tool} (${TOOLS[tool].fields.join(", ")}): ${TOOLS[tool].about}`).join("\n");
export const describeChangeFields = (areas: string[]) =>
  Object.entries(fields(areas)).map(([name, field]) => `- ${name}: ${field.description}`).join("\n");

// --- da li je izmena tražena ---

/** Počeci reči kojima se izmena traži ili javlja da je nešto urađeno. */
const REQUEST =
  /\b(doda(j|s|t|mo)|upis(i|es|at)|zapis(i|es|at)|zabelez|ubaci|stavi|zakaz|naprav|kreira|pomeri|pomera|pomakn|prebac|odloz|premest|promen|izmen|preimen|preprav|isprav|skini|uklon|zavrsi|zavrse|uradi|uradj|odradi|odradj|obavi|obavlj|gotov|obelez|oznac|stiklir|cekir|otkac|vrati|produz|planiraj|podseti|(add|put|move|mark|finish|finished|done|did|check|reschedule|postpone|rename|change|set|create|schedule)\b)/;
const NOT_REQUEST = /^\W*(sta|kako|koliko|zasto|gde|koj\w+|treba li|da li (da|treba|je|su|sam)|what|how|why|which|should)\b|\b(trebalo bi|mozda|razmisljam|should i)\b/;
/** Kratak odgovor na Rajkino pitanje: „da“, „drugu“, „za petak“. */
const MAX_REPLY = 60;

/**
 * Da li poslednja poruka sama traži izmenu. Kad ne traži, a model ipak hoće nešto da menja, korisnik to prvo potvrđuje.
 * Zato i tekst iz fajla, sa interneta ili iz beleške ne može sam da promeni ništa.
 */
export function asksForChange(message: string, previousAnswer: string): boolean {
  const plain = plainText(message).trim();
  if (!plain || NOT_REQUEST.test(plain)) return false;
  return REQUEST.test(plain) || (plain.length <= MAX_REPLY && previousAnswer.includes("?"));
}

// --- provera obrasca ---

/** Šta se menja na obavezi. Izostavljeno ostaje kako jeste, a null se sklanja. `day` je dan pod kojim se vidi u aplikaciji. */
export type TaskEdit = { title?: string; day?: Day | null; time?: Time | null; endTime?: Time | null; areaId?: string | null; areaName?: string; note?: string };

/** Proveren zahtev. Čuva se u bazi, pa ne sme da ima ništa što JSON ne pamti. */
export type Change =
  | { tool: "add_task"; item: ItemInput; repeat: RepeatRule | null; areaName: string }
  | { tool: "edit_task"; id: string; set: TaskEdit }
  | { tool: "set_task_status"; id: string; status: "done" | "open"; day: Day | null }
  | { tool: "check_habit"; id: string; isDone: boolean; day: Day };

export type ChangeContext = {
  today: Day;
  dayEndsAt: string;
  areas: Area[];
  defaultAreaId: string | null;
  newItemsPrivate: boolean;
  /** Oznake koje je model dobio uz ovaj odgovor. */
  labels: ReadonlyMap<string, PlannerRef>;
  /** Poslednje korisnikove poruke, da model ne bi sam birao oblast. */
  question: string;
};
export type ReadChange = { change: Change; ignoredArea: string } | { error: string };

const readTime = (value: string): Time | null | undefined => {
  if (value === "") return null;
  const time = /^\d:\d\d$/.test(value) ? `0${value}` : value;
  return isTime(time) ? time : undefined;
};

/** Obrazac kako ga je model popunio. Greška je na engleskom, jer je čita model i pokušava ponovo. */
export function readChange(tool: ChangeTool, input: unknown, context: ChangeContext): ReadChange {
  if (typeof input !== "object" || input === null) return { error: "The fields of the tool could not be read. Fill them in again." };
  const given = input as Record<string, unknown>;
  // Šta alat ne koristi, ne sme ni da ga pokvari.
  const has = (name: Field) => TOOLS[tool].fields.includes(name);
  const read = (name: Field) => {
    const value = has(name) && typeof given[name] === "string" ? given[name].trim() : "";
    // Model prazno polje ume da popuni i ovako.
    return value === "none" && name !== "repeat" ? "" : value;
  };
  const { today, dayEndsAt, labels } = context;
  const wrongDay = (name: string) => ({ error: `"${name}" must be a real date in the form YYYY-MM-DD, or empty.` });
  const wrongTime = { error: '"time" and "end_time" must be in the form HH:MM, or empty.' };

  const find = (kind: PlannerRef["kind"], label: string) => {
    const ref = labels.get(label.toUpperCase().replace(/[^A-Z0-9]/g, ""));
    return ref?.kind === kind ? ref.id : null;
  };
  const unknownLabel = (kind: string, label: string) => ({
    error: `There is no ${kind} "${label}" in the results you have. Look it up first, then use the label written in front of its name.`,
  });

  // Oblast koju korisnik nije pomenuo model ume da doda sam.
  const wantedArea = read("area");
  const area = context.areas.find(({ name, archived }) => !archived && name.toLowerCase() === wantedArea.toLowerCase());
  if (wantedArea && wantedArea !== REMOVE && !area) {
    return { error: `There is no area "${wantedArea}". The areas are: ${context.areas.map(({ name }) => name).join(", ") || "none"}.` };
  }
  const isWanted = area !== undefined && isNamed(area.name, context.question);
  const ignoredArea = area && !isWanted ? area.name : "";
  const title = read("title").replace(/\s+/g, " ");
  if (title.length > MAX_TITLE) return { error: `"title" may have at most ${MAX_TITLE} characters.` };
  const note = read("note");
  if (note.length > MAX_NOTE) return { error: `"note" may have at most ${MAX_NOTE} characters.` };

  if (tool === "add_task") {
    if (!title) return { error: '"title" is empty. Write the name of the task.' };
    const [givenDay, until] = [read("day"), read("until")];
    if (givenDay && !isDay(givenDay)) return wrongDay("day");
    if (until && !isDay(until)) return wrongDay("until");
    if (givenDay && givenDay < today) return { error: `${givenDay} is in the past, and today is ${today}. Use the right day, or ask the user which day they mean.` };
    const [time, endTime] = [readTime(read("time")), readTime(read("end_time"))];
    if (time === undefined || endTime === undefined) return wrongTime;
    const kind = REPEATS.find((name) => name === (read("repeat") || "none"));
    if (!kind) return { error: `"repeat" must be one of: ${REPEATS.join(", ")}.` };
    let day = givenDay || (time || kind !== "none" ? today : null);
    let repeat: RepeatRule | null = null;
    if (kind !== "none") {
      const chosen = Array.isArray(given.weekdays) ? given.weekdays : [];
      const days = DAYS.flatMap((name, index) => (chosen.includes(name) ? [index + 1] : []));
      if (kind === "days" && days.length === 0) return { error: 'With repeat "days" choose at least one of `weekdays`.' };
      repeat = toRule({ kind, days, monthDay: null, endsOn: until || null }, day!);
      day = firstOccurrence(repeat, day!);
      if (repeat.endsOn && repeat.endsOn < day) return { error: '"until" is before the first day.' };
    }
    const chosenArea = isWanted ? area : wantedArea === REMOVE ? undefined : context.areas.find(({ id }) => id === context.defaultAreaId);
    const visibility = read("visibility");
    const item = checkItem({
      kind: read("kind") === "decision" ? "decision" : "task", title, note, areaId: chosenArea?.id ?? null,
      dueDate: day && calendarDate(day, time, dayEndsAt), dueTime: time, endTime: time ? endTime : null,
      isPrivate: visibility === "private" || (visibility !== "shared" && context.newItemsPrivate),
    });
    if (item.error !== undefined) return { error: item.error };
    return { change: { tool, item: item.value, repeat, areaName: chosenArea?.name ?? "" }, ignoredArea };
  }

  if (tool === "check_habit") {
    const id = find("habit", read("habit"));
    if (!id) return unknownLabel("habit", read("habit"));
    const day = read("day") || today;
    if (!isDay(day)) return wrongDay("day");
    if (day > today || day < historyStart(today)) return { error: "A habit can be checked off only for today and the last half a year." };
    return { change: { tool, id, isDone: read("status") !== "open", day }, ignoredArea: "" };
  }

  const id = find("task", read("task"));
  if (!id) return unknownLabel("task", read("task"));

  if (tool === "set_task_status") {
    const status = read("status") === "open" ? "open" : "done";
    const day = read("day");
    if (day && !isDay(day)) return wrongDay("day");
    if (status === "done" && day && (day > today || day < addDays(today, -PAST_DAYS))) return { error: `A task can be finished only today or for one of the last ${PAST_DAYS} days.` };
    return { change: { tool, id, status, day: status === "done" && day && day !== today ? day : null }, ignoredArea: "" };
  }

  const set: TaskEdit = {};
  if (title) set.title = title;
  if (note) set.note = note;
  const day = read("day");
  if (day === REMOVE) set.day = null;
  else if (day) {
    if (!isDay(day)) return wrongDay("day");
    if (day < today) return { error: `${day} is in the past, and today is ${today}. Use the right day, or ask the user which day they mean.` };
    set.day = day;
  }
  for (const [name, key] of [["time", "time"], ["end_time", "endTime"]] as const) {
    const value = read(name);
    if (!value) continue;
    const time = value === REMOVE ? null : readTime(value);
    if (time === undefined) return wrongTime;
    set[key] = time;
  }
  if (wantedArea === REMOVE) set.areaId = null;
  else if (isWanted) Object.assign(set, { areaId: area.id, areaName: area.name });
  if (Object.keys(set).length === 0) return { error: "Nothing to change was filled in. Leave out this call, or fill in what the user wants changed." };
  return { change: { tool, id, set }, ignoredArea };
}

// --- nova vrednost obaveze ---

/** Red iz tabele `items`, onako kako ga baza ispiše u JSON-u. */
export type TaskRow = {
  title: string;
  note: string;
  area_id: number | null;
  due_date: Day | null;
  due_time: string | null;
  end_time: string | null;
};

const minutes = (time: Time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (total: number): Time => {
  const inDay = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}`;
};
const shortTime = (time: string | null) => time && time.slice(0, 5);

/** Samo polja koja se menjaju; prazno kad je sve već tako. Dan, vreme i kraj idu zajedno, jer zavise jedno od drugog. */
export function editTask(row: TaskRow, set: TaskEdit, today: Day, dayEndsAt: string): { next: Partial<TaskRow> } | { error: string } {
  const [oldTime, oldEnd] = [shortTime(row.due_time), shortTime(row.end_time)];
  const oldDay = row.due_date && logicalDay(row.due_date, oldTime, dayEndsAt);
  let time = set.time === undefined ? oldTime : set.time;
  let day = set.day === undefined ? oldDay : set.day;
  if (day === null && set.day === null) time = null;
  if (day === null && time) day = today;
  let end = set.endTime === undefined ? oldEnd : set.endTime;
  // Pomeren početak pomera i kraj, da obaveza traje isto.
  if (set.endTime === undefined && end && oldTime && time) end = toTime(minutes(end) + minutes(time) - minutes(oldTime));
  if (!time) end = null;
  const date = day && calendarDate(day, time, dayEndsAt);

  const next: Partial<TaskRow> = {};
  if (date !== row.due_date || time !== oldTime || end !== oldEnd) Object.assign(next, { due_date: date, due_time: time, end_time: end });
  if (set.title !== undefined && set.title !== row.title) next.title = set.title;
  if (set.areaId !== undefined && set.areaId !== (row.area_id === null ? null : String(row.area_id))) next.area_id = set.areaId === null ? null : Number(set.areaId);
  if (set.note) {
    next.note = row.note ? `${row.note}\n${set.note}` : set.note;
    if (next.note.length > MAX_NOTE) return { error: "There is no more room in the note of this task." };
  }
  return { next };
}

// --- opis za korisnika ---

export type ChangeKind = "add" | "move" | "edit" | "finish" | "reopen" | "check" | "uncheck";
export type ChangeState = "done" | "pending" | "undone" | "cancelled";
/** Jedna izmena ispod odgovora. `ref` je null kad obaveza ili navika više ne postoji. */
export type ChangeNote = { id: string; kind: ChangeKind; title: string; details: string; state: ChangeState; ref: PlannerRef | null };

/** Ispred naziva: šta je urađeno, i šta tek treba da se potvrdi. */
export const CHANGE_LABELS: Record<ChangeKind, { done: string; ask: string }> = {
  add: { done: "Dodato", ask: "Da dodam?" },
  move: { done: "Pomereno", ask: "Da pomerim?" },
  edit: { done: "Izmenjeno", ask: "Da izmenim?" },
  finish: { done: "Završeno", ask: "Da završim?" },
  reopen: { done: "Vraćeno u plan", ask: "Da vratim u plan?" },
  check: { done: "Navika urađena", ask: "Da štikliram naviku?" },
  uncheck: { done: "Navika nije urađena", ask: "Da skinem štiklu sa navike?" },
};

type When = { date: Day | null; time: string | null; end: string | null };

/** „pet, 25. dec u 15:00–16:00“. Uvek datum, a ne „sutra“, jer se čita i kasnije. */
export function formatWhen({ date, time, end }: When, today: Day, dayEndsAt: string): string {
  if (!date) return "bez datuma";
  const start = shortTime(time);
  return `${formatShortDay(logicalDay(date, start, dayEndsAt), today)}${start ? ` u ${start}${end ? `–${shortTime(end)}` : ""}` : ""}`;
}

export function describeAdded({ item, repeat, areaName }: Extract<Change, { tool: "add_task" }>, today: Day, dayEndsAt: string): string {
  const when = formatWhen({ date: item.dueDate, time: item.dueTime, end: item.endTime }, today, dayEndsAt);
  return [
    repeat ? `${describeRule(repeat, today).toLowerCase()}, od ${when}` : when,
    item.kind === "decision" && "odluka", areaName, item.note && "sa beleškom", !item.isPrivate && "zajednička",
  ].filter(Boolean).join(", ");
}

export function describeEdited(row: TaskRow, next: Partial<TaskRow>, areaName: string, today: Day, dayEndsAt: string): { kind: "move" | "edit"; details: string } {
  const isMoved = "due_date" in next;
  const whenOf = ({ due_date, due_time, end_time }: Pick<TaskRow, "due_date" | "due_time" | "end_time">) =>
    formatWhen({ date: due_date, time: due_time, end: end_time }, today, dayEndsAt);
  const others = [
    next.title !== undefined && `ranije „${row.title}“`,
    "area_id" in next && (next.area_id === null ? "bez oblasti" : `oblast ${areaName}`),
    next.note !== undefined && "dopunjena beleška",
  ].filter(Boolean);
  const moved = isMoved && `${whenOf(row)} → ${whenOf({ ...row, ...next })}`;
  return { kind: isMoved && others.length === 0 ? "move" : "edit", details: [moved, ...others].filter(Boolean).join(", ") };
}
