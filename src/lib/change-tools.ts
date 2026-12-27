import * as z from "zod";
import { addDays, calendarDate, formatShortDay, logicalDay, PAST_DAYS, type Day, type Time } from "./day.ts";
import { describeSchedule, historyStart } from "./habit-schedule.ts";
import type { PlannerRef } from "./planner-refs.ts";
import { isNamed, toFunction } from "./planner-tools.ts";
import { plainText } from "./quick-entry.ts";
import { dayOf, formatReminderDate, planReminder, remindAt, shiftReminder, type LocalTime, type ReminderChoice } from "./reminder.ts";
import { describeRule, firstOccurrence, toRule, type RepeatChoice, type RepeatRule } from "./repeat.ts";
import type { Area, HabitInput, ItemInput, ItemKind, ItemStatus, ReminderInput } from "./types";
import { checkHabit, checkItem, isDay, isTime, MAX_NOTE, MAX_TITLE } from "./validation.ts";

// Alati kojima Rajka menja obaveze, navike i podsetnike: obrazac za model, provera popunjenog i opis onoga što se menja.
// Ovde se ništa ne upisuje, to radi `changes.ts`.

export const CHANGE_TOOLS = [
  "add_task", "edit_task", "set_task_status", "change_tasks", "stop_repeat", "delete_task", "check_habit", "add_habit", "edit_habit", "manage_habit",
  "add_reminder", "edit_reminder", "delete_reminder",
] as const;
export type ChangeTool = (typeof CHANGE_TOOLS)[number];
export const isChangeTool = (tool: unknown): tool is ChangeTool => CHANGE_TOOLS.some((name) => name === tool);

/** Koliko izmena najviše za jedan odgovor. Grupna izmena je jedna. */
export const MAX_CHANGES = 10;
/** Koliko postojećih obaveza može da se promeni bez potvrde. Preko toga je to izmena više njih odjednom. */
export const MAX_SINGLE = 3;
/** Koliko obaveza najviše u jednoj grupnoj izmeni. */
const MAX_BULK = 200;

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const REPEATS = ["none", "daily", "workdays", "weekly", "monthly", "days"] as const;
/** U izmeni: skloni ono što sada piše. Prazno polje znači da ostaje kako jeste. */
const REMOVE = "remove";
const BULK_ACTIONS = ["finish", "reopen", "drop", "delete", "move", "area", "private", "shared"] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];
const SCHEDULES = ["", "daily", "days", "times_a_week"] as const;

// --- opis za model ---

const fields = (areas: string[]) => ({
  task: z.string().describe('The label of the task from the lookup results, for example "T3". Never guess it.'),
  habit: z.string().describe('The label of the habit from the lookup results, for example "H1". Never guess it.'),
  reminder_label: z.string().describe('The label of the separate reminder from the lookup results, for example "R2". Never guess it.'),
  tasks: z.array(z.string()).describe('change_tasks: the labels of all the tasks to change, for example ["T1", "T4"]. Otherwise an empty list.'),
  all_dates: z.boolean().describe("change_tasks: true to include also the other dates of repeating tasks that the lookup counted (\"more of the same task\"). Otherwise false."),
  action: z.enum(["", ...BULK_ACTIONS]).describe('change_tasks: what to do with all of them. "move" needs `day`, "area" needs `area`, "drop" gives up on them, "delete" erases them forever. Otherwise empty.'),
  title: z.string().describe("Adding: a short name in the user's words, without the day, time and area, starting with a capital letter, in Serbian Latin script. Editing: the new name, or empty to keep it."),
  kind: z.enum(["", "task", "decision"]).describe('"decision" only when the user calls it a decision (odluka), "task" to turn a decision into a task. Otherwise empty.'),
  day: z.string().describe(`YYYY-MM-DD. add_task: the day, or empty if the user named none; for a repeating task the first day. edit_task and change_tasks "move": the new day, empty to keep it, "${REMOVE}" to remove the date. set_task_status, check_habit and change_tasks "finish": the day it was done, or empty for today. add_reminder: the date, for a repeating one the first possible date, or empty if the user named none. edit_reminder: the new date, empty to keep it.`),
  time: z.string().describe(`HH:MM, 24 hours. Empty if the user named none. edit_task: empty to keep it, "${REMOVE}" to remove it. add_reminder always needs it. edit_reminder: empty to keep it.`),
  reminder: z.string().describe(`Reminder that goes with the task: "HH:MM" on the day of the task, or "YYYY-MM-DD HH:MM" for another day, for example the evening before. Only when the user asks to be reminded; if they name no time, use the time of the task. Otherwise empty. edit_task: empty to keep it (it moves together with the task), "${REMOVE}" to turn it off.`),
  end_time: z.string().describe(`HH:MM, only if the user said when it ends. edit_task: empty to keep the length, "${REMOVE}" to remove it.`),
  area: z.enum(["", REMOVE, ...areas]).describe(`Only when the user names the area: its exact name. Otherwise empty. When editing, "${REMOVE}" removes it.`),
  note: z.string().describe(`Details that the user wants written in the note, otherwise empty. edit_task: "${REMOVE}" empties the note. Reminders: the text of the notification, only if there is more to say than the title; edit_reminder replaces it.`),
  note_mode: z.enum(["add", "replace"]).describe('edit_task: "add" writes below the present note. "replace" only when the user wants it rewritten: then `note` is the whole new note.'),
  visibility: z.enum(["default", "private", "shared"]).describe('Other than "default" only when the user says who may see the task or get the reminder.'),
  scope: z.enum(["one", "following"]).describe('edit_task, only for a repeating task: "one" changes that date, "following" that one and all later dates. "following" only when the user says so ("i sve naredne", "ubuduće", "svaki").'),
  repeat: z.enum(REPEATS).describe('add_task, add_reminder, edit_task to make an open task repeat, or edit_reminder to change how it repeats. "weekly" is on the weekday of `day`, "monthly" on its day of the month, "days" on the chosen `weekdays`.'),
  weekdays: z.array(z.enum(DAYS)).describe('Only with repeat "days" or schedule "days", otherwise an empty list.'),
  until: z.string().describe("The last day of a repeating task, YYYY-MM-DD, or empty. stop_repeat: the last date that stays, or empty to remove that date and all later ones."),
  status: z.enum(["done", "open", "dropped"]).describe('"done" finishes the task or checks off the habit, "open" returns it, "dropped" gives up on a task ("otkaži", "odustajem"); it stays among the closed ones.'),
  skip_next: z.boolean().describe("edit_reminder: true to leave out only the next time of a repeating reminder. Otherwise false."),
  schedule: z.enum(SCHEDULES).describe('Habits: "daily", "days" on the chosen `weekdays`, "times_a_week" with `times`. Empty to keep it, and when adding a habit without a schedule, which means daily.'),
  times: z.enum(["", "1", "2", "3", "4", "5", "6", "7"]).describe('How many times a week, only with schedule "times_a_week".'),
  habit_action: z.enum(["", "archive", "restore", "delete"]).describe('manage_habit: "archive" stops tracking and keeps the history, "restore" returns an archived one, "delete" erases it forever with its history.'),
});
type Field = keyof ReturnType<typeof fields>;

const TOOLS: Record<ChangeTool, { about: string; fields: Field[] }> = {
  add_task: {
    about: "Adds one task or decision, also a repeating one. For several tasks call it once for each.",
    fields: ["title", "kind", "day", "time", "end_time", "reminder", "area", "note", "visibility", "repeat", "weekdays", "until"],
  },
  edit_task: {
    about: "Changes one task: day, time, name, area, note, privacy, its reminder, or makes it repeat. Fill in only what changes. Of a repeating task it changes that one date, or with scope \"following\" that one and all later dates, but then without `day`: to move a repetition to other weekdays use stop_repeat and then add_task.",
    fields: ["task", "scope", "title", "kind", "day", "time", "end_time", "reminder", "area", "note", "note_mode", "visibility", "repeat", "weekdays", "until"],
  },
  set_task_status: {
    about: `Finishes one task, also for one of the last ${PAST_DAYS} days, gives up on it, or returns a closed one to the plan.`,
    fields: ["task", "status", "day"],
  },
  change_tasks: {
    about: `Does the same thing to several tasks at once. Use it instead of repeating other tools whenever the same change goes for more than ${MAX_SINGLE} tasks. The user confirms it with one tap.`,
    fields: ["tasks", "all_dates", "action", "day", "area"],
  },
  stop_repeat: {
    about: "Ends a repeating task: removes its open dates from the given one on. Finished ones stay.",
    fields: ["task", "until"],
  },
  delete_task: {
    about: "Erases one task forever; of a repeating task only that date. Only when the user says delete (obriši); for giving up use set_task_status. The user confirms it with a tap.",
    fields: ["task"],
  },
  check_habit: {
    about: "Checks off a habit for one day, or takes the check back. For several days call it once for each.",
    fields: ["habit", "status", "day"],
  },
  add_habit: { about: "Adds one habit.", fields: ["title", "area", "schedule", "weekdays", "times"] },
  edit_habit: { about: "Changes the name, area or schedule of a habit. Fill in only what changes.", fields: ["habit", "title", "area", "schedule", "weekdays", "times"] },
  manage_habit: { about: "Archives, restores or deletes a habit. When the user only wants to stop a habit, archive it. Deleting is confirmed by the user with a tap.", fields: ["habit", "habit_action"] },
  add_reminder: {
    about: "Adds one separate reminder, not tied to any task, once or repeating. It needs a time. For a task that should also remind, use add_task with `reminder` instead.",
    fields: ["title", "note", "day", "time", "visibility", "repeat", "weekdays", "until"],
  },
  edit_reminder: {
    about: "Changes one separate reminder, or skips its next time. Fill in only what changes. A reminder that belongs to a task is changed with edit_task. To make a repeating one happen only once, delete it and add a new one.",
    fields: ["reminder_label", "title", "note", "day", "time", "visibility", "repeat", "weekdays", "until", "skip_next"],
  },
  delete_reminder: { about: "Deletes one separate reminder.", fields: ["reminder_label"] },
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
  /\b(doda(j|s|t|mo)|upis(i|es|at)|zapis(i|es|at)|zabelez|ubaci|stavi|zakaz|naprav|kreira|pomeri|pomera|pomakn|prebac|odloz|premest|promen|izmen|preimen|preprav|isprav|skini|uklon|zavrsi|zavrse|uradi|uradj|odradi|odradj|obavi|obavlj|gotov|obelez|oznac|stiklir|cekir|otkac|vrati|produz|planiraj|podseti|otkaz|obris|izbris|brisi|arhivir|preskoc|preskac|prekin|ukin|sakrij|podeli|ponavlja|odust|neka\b|hocu|zelim|nemoj vise|(add|put|move|mark|finish|finished|done|did|check|reschedule|postpone|rename|change|set|create|schedule|delete|remove|cancel|archive|stop|repeat)\b)/;
const NOT_REQUEST = /^\W*(sta|kako|koliko|zasto|gde|koj\w+|treba li|da li (da|treba|je|su|sam)|what|how|why|which|should)\b|\b(trebalo bi|mozda|razmisljam|should i)\b/;
/** Kratak odgovor na Rajkino pitanje: „da“, „drugu“, „za petak“. */
const MAX_REPLY = 60;

/**
 * Da li poslednja poruka sama traži izmenu. Kad ne traži, a model ipak hoće nešto da menja, korisnik to prvo potvrđuje.
 * Zato tekst iz fajla, sa interneta ili iz beleške ne može sam da promeni plan.
 */
export function asksForChange(message: string, previousAnswer: string): boolean {
  const plain = plainText(message).trim();
  if (!plain || NOT_REQUEST.test(plain)) return false;
  return REQUEST.test(plain) || (plain.length <= MAX_REPLY && previousAnswer.includes("?"));
}

// --- provera obrasca ---

/** Šta se menja na obavezi. Izostavljeno ostaje kako jeste, a null se sklanja. `day` je dan pod kojim se vidi u aplikaciji. */
export type TaskEdit = {
  title?: string; kind?: ItemKind; day?: Day | null; time?: Time | null; endTime?: Time | null; areaId?: string | null; areaName?: string;
  note?: string; replacesNote?: boolean; isPrivate?: boolean;
  /** Bez dana je na dan obaveze. */
  reminder?: ReminderChoice | null;
};
export type ReminderEdit = { title?: string; note?: string; isPrivate?: boolean; day?: Day; time?: Time; repeat?: RepeatChoice };
export type HabitEdit = Partial<Pick<HabitInput, "name" | "areaId" | "schedule" | "weekdays" | "weeklyTarget">>;

/** Proveren zahtev. Čuva se u bazi, pa ne sme da ima ništa što JSON ne pamti. */
export type Change =
  | { tool: "add_task"; item: ItemInput; repeat: RepeatRule | null; areaName: string }
  /** `repeat` od obične obaveze pravi stalnu. Raniji zapisi nemaju poslednja dva polja. */
  | { tool: "edit_task"; id: string; set: TaskEdit; isFollowing?: boolean; repeat?: RepeatChoice | null }
  | { tool: "set_task_status"; id: string; status: ItemStatus; day: Day | null }
  | { tool: "change_tasks"; ids: string[]; action: BulkAction; day: Day | null; areaId: string | null; areaName: string }
  | { tool: "stop_repeat"; id: string; lastDay: Day | null }
  | { tool: "delete_task"; id: string }
  | { tool: "check_habit"; id: string; isDone: boolean; day: Day }
  | { tool: "add_habit"; habit: HabitInput; areaName: string }
  | { tool: "edit_habit"; id: string; set: HabitEdit; areaName: string }
  | { tool: "manage_habit"; id: string; action: "archive" | "restore" | "delete" }
  | { tool: "add_reminder"; reminder: Pick<ReminderInput, "title" | "note" | "isPrivate" | "repeat">; at: LocalTime }
  | { tool: "edit_reminder"; id: string; set: ReminderEdit; skipsNext: boolean }
  | { tool: "delete_reminder"; id: string };

/** Trajno brisanje i više obaveza odjednom uvek čekaju dodir. Sve ostalo se radi odmah, uz „Poništi“. */
export const needsConfirm = (change: Change): boolean =>
  change.tool === "change_tasks" || erases(change);

/** Trajno obrisano ne može da se vrati, pa i dugme to kaže. */
export const erases = (change: Change): boolean =>
  change.tool === "delete_task" || ((change.tool === "change_tasks" || change.tool === "manage_habit") && change.action === "delete");
export const CONFIRM_BUTTONS = { erase: "Obriši zauvek", other: "Potvrdi" };

/** Obaveza ili navika koju je model dobio. `ids` su i ostali nađeni termini iste stalne obaveze. */
export type Labeled = PlannerRef & { ids: string[] };

export type ChangeContext = {
  today: Day;
  /** Pravi datum i vreme, za podsetnike. */
  now: LocalTime;
  dayEndsAt: string;
  areas: Area[];
  defaultAreaId: string | null;
  newItemsPrivate: boolean;
  /** Oznake koje je model dobio uz ovaj odgovor. */
  labels: ReadonlyMap<string, Labeled>;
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
  const { today, now, dayEndsAt, labels } = context;
  const wrongDay = (name: string) => ({ error: `"${name}" must be a real date in the form YYYY-MM-DD, or empty.` });
  const wrongTime = { error: '"time" and "end_time" must be in the form HH:MM, or empty.' };

  const findRef = (kind: PlannerRef["kind"], label: string) => {
    const ref = labels.get(label.toUpperCase().replace(/[^A-Z0-9]/g, ""));
    return ref?.kind === kind ? ref : null;
  };
  const find = (kind: PlannerRef["kind"], label: string) => findRef(kind, label)?.id ?? null;
  const unknownLabel = (kind: string, label: string) => ({
    error: `There is no ${kind} "${label}" in the results you have. Look it up first, then use the label written in front of its name.`,
  });

  /** Podsetnik uz obavezu. */
  const readReminder = (): ReminderChoice | null | undefined => {
    const match = /^(?:(\d{4}-\d{2}-\d{2})[ T]+)?(\d{1,2}:\d{2})$/.exec(read("reminder"));
    const time = match && readTime(match[2]);
    if (!match || !time || (match[1] && !isDay(match[1]))) return undefined;
    return { day: match[1] ?? null, time };
  };
  const wrongReminder = { error: '"reminder" must be in the form HH:MM or YYYY-MM-DD HH:MM, or empty.' };
  const inPast = (at: string) => ({ error: `${at.replace("T", " ")} is in the past, and it is now ${now.replace("T", " ")}. Use a later time, or ask the user.` });
  /** Prvi put kad je na satu toliko. */
  const nearestDay = (time: Time) => (`${dayOf(now)}T${time}` > now ? dayOf(now) : addDays(dayOf(now), 1));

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

  const listed = has("weekdays") && Array.isArray(given.weekdays) ? given.weekdays : [];
  const days = DAYS.flatMap((name, index) => (listed.includes(name) ? [index + 1] : []));
  const until = read("until");
  if (until && !isDay(until)) return wrongDay("until");

  if (tool === "add_task") {
    if (!title) return { error: '"title" is empty. Write the name of the task.' };
    const givenDay = read("day");
    if (givenDay && !isDay(givenDay)) return wrongDay("day");
    if (givenDay && givenDay < today) return { error: `${givenDay} is in the past, and today is ${today}. Use the right day, or ask the user which day they mean.` };
    const [time, endTime] = [readTime(read("time")), readTime(read("end_time"))];
    if (time === undefined || endTime === undefined) return wrongTime;
    const kind = REPEATS.find((name) => name === (read("repeat") || "none"));
    if (!kind) return { error: `"repeat" must be one of: ${REPEATS.join(", ")}.` };
    let day = givenDay || (time || kind !== "none" ? today : null);
    let repeat: RepeatRule | null = null;
    if (kind !== "none") {
      if (kind === "days" && days.length === 0) return { error: 'With repeat "days" choose at least one of `weekdays`.' };
      repeat = toRule({ kind, days, monthDay: null, endsOn: until || null }, day!);
      day = firstOccurrence(repeat, day!);
      if (repeat.endsOn && repeat.endsOn < day) return { error: '"until" is before the first day.' };
    }
    const chosenArea = isWanted ? area : wantedArea === REMOVE ? undefined : context.areas.find(({ id }) => id === context.defaultAreaId);
    const visibility = read("visibility");
    const wanted = read("reminder") && read("reminder") !== REMOVE ? readReminder() : null;
    if (wanted === undefined) return wrongReminder;
    const reminder = wanted && !wanted.day && !day ? { ...wanted, day: nearestDay(wanted.time!) } : wanted;
    const item = checkItem({
      kind: read("kind") === "decision" ? "decision" : "task", title, note, areaId: chosenArea?.id ?? null,
      dueDate: day && calendarDate(day, time, dayEndsAt), dueTime: time, endTime: time ? endTime : null,
      isPrivate: visibility === "private" || (visibility !== "shared" && context.newItemsPrivate), reminder,
    });
    if (item.error !== undefined) return { error: item.error };
    const at = remindAt(item.value.reminder, item.value);
    if (at && at <= now && !repeat) return inPast(at);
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

  if (tool === "add_habit" || tool === "edit_habit") {
    const wanted = read("schedule");
    if (wanted === "days" && days.length === 0) return { error: 'With schedule "days" choose at least one of `weekdays`.' };
    if (wanted === "times_a_week" && !/^[1-7]$/.test(read("times"))) return { error: 'With schedule "times_a_week" choose `times`, from 1 to 7.' };
    if (!SCHEDULES.some((name) => name === wanted)) return { error: '"schedule" must be daily, days, times_a_week or empty.' };
    const schedule: Pick<HabitInput, "schedule" | "weekdays" | "weeklyTarget"> =
      wanted === "days" ? { schedule: "weekdays", weekdays: days, weeklyTarget: null }
      : wanted === "times_a_week" ? { schedule: "weekly_count", weekdays: null, weeklyTarget: Number(read("times")) }
      : { schedule: "daily", weekdays: null, weeklyTarget: null };
    const areaName = isWanted ? area.name : "";
    // Proverava i dužinu naziva, koja je za naviku manja.
    const checked = checkHabit({ name: title || (tool === "edit_habit" ? "-" : ""), areaId: isWanted ? area.id : null, ...schedule });
    if (checked.error !== undefined) return { error: checked.error };
    if (tool === "add_habit") return { change: { tool, habit: checked.value, areaName }, ignoredArea };
    const id = find("habit", read("habit"));
    if (!id) return unknownLabel("habit", read("habit"));
    const set: HabitEdit = { ...(title && { name: title }), ...((isWanted || wantedArea === REMOVE) && { areaId: checked.value.areaId }), ...(wanted && schedule) };
    if (Object.keys(set).length === 0) return { error: "Nothing to change was filled in. Fill in what the user wants changed." };
    return { change: { tool, id, set, areaName }, ignoredArea };
  }

  if (tool === "manage_habit") {
    const id = find("habit", read("habit"));
    if (!id) return unknownLabel("habit", read("habit"));
    const action = (["archive", "restore", "delete"] as const).find((name) => name === read("habit_action"));
    return action ? { change: { tool, id, action }, ignoredArea: "" } : { error: '"habit_action" must be archive, restore or delete.' };
  }

  if (tool === "add_reminder" || tool === "edit_reminder" || tool === "delete_reminder") {
    const label = read("reminder_label");
    const id = tool === "add_reminder" ? "" : find("reminder", label);
    if (id === null) return unknownLabel("separate reminder", label);
    if (tool === "delete_reminder") return { change: { tool, id }, ignoredArea: "" };
    const [day, time, visibility] = [read("day"), readTime(read("time")), read("visibility")];
    if (day && !isDay(day)) return wrongDay("day");
    if (time === undefined) return wrongTime;
    const kind = REPEATS.find((name) => name === (read("repeat") || "none"));
    if (!kind) return { error: `"repeat" must be one of: ${REPEATS.join(", ")}.` };
    if (kind === "days" && days.length === 0) return { error: 'With repeat "days" choose at least one of `weekdays`.' };
    const repeat = kind === "none" ? null : { kind, days, monthDay: null, endsOn: until || null };
    if (tool === "add_reminder") {
      if (!title) return { error: '"title" is empty. Write what to remind of.' };
      if (!time) return { error: '"time" is empty, and a reminder needs one. Ask the user at what time.' };
      const start = day || (repeat ? dayOf(now) : nearestDay(time));
      const rule = repeat && toRule(repeat, start);
      const plan = planReminder({ day: start, time, repeat: rule }, now);
      if ("error" in plan) return rule ? { error: '"until" is before the first reminder.' } : inPast(`${start}T${time}`);
      const isPrivate = visibility === "private" || (visibility !== "shared" && context.newItemsPrivate);
      return { change: { tool, reminder: { title, note: note === REMOVE ? "" : note, isPrivate, repeat: rule }, at: plan.at }, ignoredArea: "" };
    }
    const set: ReminderEdit = {
      ...(title && { title }), ...(note && { note: note === REMOVE ? "" : note }), ...(day && { day }), ...(time && { time }), ...(repeat && { repeat }),
      ...((visibility === "private" || visibility === "shared") && { isPrivate: visibility === "private" }),
    };
    const skipsNext = given.skip_next === true;
    if (skipsNext && (day || time || repeat)) return { error: 'Use either "skip_next" or a new day, time or repeat, not both.' };
    if (Object.keys(set).length === 0 && !skipsNext) return { error: "Nothing to change was filled in. Fill in what the user wants changed." };
    return { change: { tool, id, set, skipsNext }, ignoredArea: "" };
  }

  if (tool === "change_tasks") {
    const action = BULK_ACTIONS.find((name) => name === read("action"));
    if (!action) return { error: `"action" must be one of: ${BULK_ACTIONS.join(", ")}.` };
    const names = Array.isArray(given.tasks) ? given.tasks.map(String) : [];
    if (names.length === 0) return { error: '"tasks" is empty. Write the labels of the tasks from the results.' };
    const refs = names.map((name) => findRef("task", name));
    const unknown = names.find((_, index) => !refs[index]);
    if (unknown !== undefined) return unknownLabel("task", unknown);
    const ids = [...new Set(refs.flatMap((ref) => (given.all_dates === true ? ref!.ids : [ref!.id])))];
    if (ids.length > MAX_BULK) return { error: `At most ${MAX_BULK} dates fit in one change. Use a shorter period.` };
    const day = read("day");
    if (day && day !== REMOVE && !isDay(day)) return wrongDay("day");
    if (action === "move" && !day) return { error: `"move" needs "day", or "${REMOVE}" to remove the date.` };
    if (action === "move" && day !== REMOVE && day < today) return { error: `${day} is in the past, and today is ${today}. Use the right day.` };
    if (action === "finish" && day && (day > today || day < addDays(today, -PAST_DAYS))) return { error: `Tasks can be finished only today or for one of the last ${PAST_DAYS} days.` };
    if (action === "area" && !isWanted && wantedArea !== REMOVE) return { error: '"area" is empty, or the user did not name it.' };
    const isDated = action === "move" || (action === "finish" && day !== today);
    return {
      change: {
        tool, ids, action, day: isDated && day && day !== REMOVE ? day : null,
        areaId: action === "area" && isWanted ? area.id : null, areaName: action === "area" && isWanted ? area.name : "",
      },
      ignoredArea: "",
    };
  }

  const id = find("task", read("task"));
  if (!id) return unknownLabel("task", read("task"));

  if (tool === "delete_task") return { change: { tool, id }, ignoredArea: "" };
  if (tool === "stop_repeat") return { change: { tool, id, lastDay: until || null }, ignoredArea: "" };

  if (tool === "set_task_status") {
    const status = (["open", "dropped"] as const).find((name) => name === read("status")) ?? "done";
    const day = read("day");
    if (day && !isDay(day)) return wrongDay("day");
    if (status === "done" && day && (day > today || day < addDays(today, -PAST_DAYS))) return { error: `A task can be finished only today or for one of the last ${PAST_DAYS} days.` };
    return { change: { tool, id, status, day: status === "done" && day && day !== today ? day : null }, ignoredArea: "" };
  }

  const set: TaskEdit = {};
  if (title) set.title = title;
  const kind = read("kind");
  if (kind === "task" || kind === "decision") set.kind = kind;
  if (note === REMOVE) Object.assign(set, { note: "", replacesNote: true });
  else if (note) Object.assign(set, { note, ...(read("note_mode") === "replace" && { replacesNote: true }) });
  const visibility = read("visibility");
  if (visibility === "private" || visibility === "shared") set.isPrivate = visibility === "private";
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
  if (read("reminder") === REMOVE) set.reminder = null;
  else if (read("reminder")) {
    const reminder = readReminder();
    if (reminder === undefined) return wrongReminder;
    set.reminder = reminder;
  }
  if (wantedArea === REMOVE) set.areaId = null;
  else if (isWanted) Object.assign(set, { areaId: area.id, areaName: area.name });
  const repeats = REPEATS.find((name) => name === (read("repeat") || "none"));
  if (!repeats) return { error: `"repeat" must be one of: ${REPEATS.join(", ")}.` };
  if (repeats === "days" && days.length === 0) return { error: 'With repeat "days" choose at least one of `weekdays`.' };
  const repeat = repeats === "none" ? null : { kind: repeats, days, monthDay: null, endsOn: until || null };
  const isFollowing = read("scope") === "following";
  if (isFollowing && repeat) return { error: 'Use either scope "following" or "repeat", not both.' };
  if (isFollowing && set.day !== undefined) return { error: 'With scope "following" the day cannot be changed. To move a repetition to other weekdays, use stop_repeat and then add_task.' };
  if (Object.keys(set).length === 0 && !repeat) return { error: "Nothing to change was filled in. Leave out this call, or fill in what the user wants changed." };
  return { change: { tool, id, set, isFollowing, repeat }, ignoredArea };
}

// --- nova vrednost obaveze ---

/** Red iz tabele `items`, onako kako ga baza ispiše u JSON-u. */
export type TaskRow = {
  kind: ItemKind;
  title: string;
  note: string;
  is_private: boolean;
  area_id: number | null;
  due_date: Day | null;
  due_time: string | null;
  end_time: string | null;
  remind_at: string | null;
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
  // Bez posebnog zahteva podsetnik ostaje isto toliko pre obaveze.
  const oldReminder = row.remind_at && row.remind_at.slice(0, 16);
  const reminder =
    set.reminder === undefined
      ? oldReminder && shiftReminder(oldReminder, { dueDate: row.due_date, dueTime: oldTime }, { dueDate: date, dueTime: time })
      : set.reminder && `${set.reminder.day ?? date ?? today}T${set.reminder.time}`;
  if (reminder !== oldReminder) next.remind_at = reminder;
  if (set.title !== undefined && set.title !== row.title) next.title = set.title;
  if (set.kind !== undefined && set.kind !== row.kind) next.kind = set.kind;
  if (set.isPrivate !== undefined && set.isPrivate !== row.is_private) next.is_private = set.isPrivate;
  if (set.areaId !== undefined && set.areaId !== (row.area_id === null ? null : String(row.area_id))) next.area_id = set.areaId === null ? null : Number(set.areaId);
  if (set.note !== undefined) {
    const note = row.note && !set.replacesNote ? `${row.note}\n${set.note}` : set.note;
    if (note !== row.note) next.note = note;
    if (note.length > MAX_NOTE) return { error: "There is no more room in the note of this task." };
  }
  return { next };
}

// --- opis za korisnika ---

export type ChangeKind =
  | "add" | "move" | "edit" | "finish" | "reopen" | "drop" | "delete" | "follow" | "repeat" | "stop" | "check" | "uncheck"
  | "habit_add" | "habit_edit" | "habit_archive" | "habit_restore" | "habit_delete"
  | "reminder_add" | "reminder_edit" | "reminder_delete";
/** Trajno obrisano ne može da se vrati. */
export const canUndo = (kind: ChangeKind) => kind !== "delete" && kind !== "habit_delete";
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
  drop: { done: "Otkazano", ask: "Da otkažem?" },
  delete: { done: "Trajno obrisano", ask: "Da trajno obrišem?" },
  follow: { done: "Izmenjeno za ovaj i naredne termine", ask: "Da izmenim ovaj i naredne termine?" },
  repeat: { done: "Sada se ponavlja", ask: "Da se ponavlja?" },
  stop: { done: "Prekinuto ponavljanje", ask: "Da prekinem ponavljanje?" },
  check: { done: "Navika urađena", ask: "Da štikliram naviku?" },
  uncheck: { done: "Navika nije urađena", ask: "Da skinem štiklu sa navike?" },
  habit_add: { done: "Dodata navika", ask: "Da dodam naviku?" },
  habit_edit: { done: "Izmenjena navika", ask: "Da izmenim naviku?" },
  habit_archive: { done: "Arhivirana navika", ask: "Da arhiviram naviku?" },
  habit_restore: { done: "Vraćena navika", ask: "Da vratim naviku?" },
  habit_delete: { done: "Trajno obrisana navika", ask: "Da trajno obrišem naviku i celu njenu istoriju?" },
  reminder_add: { done: "Dodat podsetnik", ask: "Da dodam podsetnik?" },
  reminder_edit: { done: "Izmenjen podsetnik", ask: "Da izmenim podsetnik?" },
  reminder_delete: { done: "Obrisan podsetnik", ask: "Da obrišem podsetnik?" },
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
  const reminder = remindAt(item.reminder, item);
  return [
    repeat ? `${describeRule(repeat, today).toLowerCase()}, od ${when}` : when,
    item.kind === "decision" && "odluka", areaName, item.note && "sa beleškom", !item.isPrivate && "zajednička",
    reminder && `podsetnik ${formatReminderDate(reminder, today)}`,
  ].filter(Boolean).join(", ");
}

export function describeEdited(row: TaskRow, next: Partial<TaskRow>, areaName: string, today: Day, dayEndsAt: string): { kind: "move" | "edit"; details: string } {
  const isMoved = "due_date" in next;
  const whenOf = ({ due_date, due_time, end_time }: Pick<TaskRow, "due_date" | "due_time" | "end_time">) =>
    formatWhen({ date: due_date, time: due_time, end: end_time }, today, dayEndsAt);
  const others = [
    next.title !== undefined && `ranije „${row.title}“`,
    "area_id" in next && (next.area_id === null ? "bez oblasti" : `oblast ${areaName}`),
    next.kind !== undefined && (next.kind === "decision" ? "sada je odluka" : "sada je zadatak"),
    next.note !== undefined && (next.note === "" ? "obrisana beleška" : row.note && !next.note.startsWith(row.note) ? "nova beleška" : "dopunjena beleška"),
    next.is_private !== undefined && (next.is_private ? "sada je privatna" : "sada je zajednička"),
  ].filter(Boolean);
  const moved = isMoved && `${whenOf(row)} → ${whenOf({ ...row, ...next })}`;
  const reminder = next.remind_at !== undefined && (next.remind_at ? `podsetnik ${formatReminderDate(next.remind_at, today)}` : "bez podsetnika");
  return { kind: isMoved && others.length === 0 ? "move" : "edit", details: [moved, ...others, reminder].filter(Boolean).join(", ") };
}

/** „svakog petka, sledeći put pet, 1. jan u 18:00“ */
export const describeReminder = ({ note, isPrivate, repeat }: Pick<ReminderInput, "note" | "isPrivate" | "repeat">, at: LocalTime, today: Day): string =>
  [
    repeat ? `${describeRule(repeat, today).toLowerCase()}, sledeći put ${formatReminderDate(at, today)}` : formatReminderDate(at, today),
    note && "sa tekstom", !isPrivate && "zajednički",
  ].filter(Boolean).join(", ");

export const BULK_KINDS: Record<BulkAction, ChangeKind> = {
  finish: "finish", reopen: "reopen", drop: "drop", delete: "delete", move: "move", area: "edit", private: "edit", shared: "edit",
};

/** „5 obaveza“, „22 obaveze“ */
export function countTasksText(count: number): string {
  const [last, teens] = [count % 10, count % 100];
  return `${count} ${last >= 2 && last <= 4 && (teens < 12 || teens > 14) ? "obaveze" : "obaveza"}`;
}

const MAX_NAMES = 5;
/** Šta se radi sa svima, pa njihovi nazivi. `skipped` su tuđe, koje ovaj nalog ne sme tako da menja. */
export function describeBulk({ action, day, areaName }: Extract<Change, { tool: "change_tasks" }>, titles: string[], skipped: number, today: Day): string {
  const names = [...new Set(titles)];
  const what =
    action === "move" ? (day ? `na ${formatShortDay(day, today)}` : "bez datuma")
    : action === "finish" ? (day ? `za ${formatShortDay(day, today)}` : "")
    : action === "area" ? (areaName ? `oblast ${areaName}` : "bez oblasti")
    : action === "private" ? "sada su privatne" : action === "shared" ? "sada su zajedničke" : "";
  const list = names.slice(0, MAX_NAMES).join(", ") + (names.length > MAX_NAMES ? ` i još ${names.length - MAX_NAMES}` : "");
  return `${[what, list].filter(Boolean).join(": ")}${skipped > 0 ? ` (bez ${skipped} koje nisu tvoje)` : ""}`;
}

export const describeHabitInput = (habit: Pick<HabitInput, "schedule" | "weekdays" | "weeklyTarget">, areaName: string): string =>
  [describeSchedule(habit).toLowerCase(), areaName].filter(Boolean).join(", ");
