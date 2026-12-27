import type { ModelChoice } from "./chat-models.ts";
import { AGENT_CAPS, ALL_CAPS, capsFor, CREDIT_CAPS, leastCredits, MAX_CREDIT_CAP, WEB_CHOICES, type WebMode } from "./web-modes.ts";

/** Šta je u chatu izabrano pored modela. Chat to pamti sa svakim pitanjem. */
export type ChatOptions = {
  web: WebMode;
  creditCap: number;
  visuals: boolean;
  /** Ikonica prozora: uz pitanje ide i uputstvo o aplikaciji (`app-guide.ts`). */
  guide: boolean;
};

export const ANSWER_LENGTHS = [
  { value: "short", label: "Kratko" },
  { value: "medium", label: "Srednje" },
  { value: "detailed", label: "Detaljno" },
] as const;
type AnswerLength = (typeof ANSWER_LENGTHS)[number]["value"];

/** Podešavanja naloga. Model, internet i ostali izbori važe samo za nov chat, dok se u njemu ne izabere drugačije. */
export type RajkaSettings = ModelChoice &
  ChatOptions & {
    /** Ide uz svako pitanje, u svakom chatu. */
    about: string;
    /** Korisnikova pravila za odgovore. */
    rules: string;
    answerLength: AnswerLength;
    isPrivate: boolean;
    /** Najviše kredita kad Rajka istražuje. */
    taskCredits: number;
    /** Da li plan prvo pokaže, ili odmah kreće. */
    showPlan: boolean;
    /** Da li sme da pogleda obaveze i navike. */
    seesPlanner: boolean;
    /** Da li sme i da ih menja. Važi samo uz `seesPlanner`. */
    changesPlanner: boolean;
    /** Da li gleda i ostale kanale i chatove. */
    seesChats: boolean;
    /** Da li sama pamti trajne stvari o korisniku i koristi zapamćeno. */
    remembers: boolean;
  };
/** Koliko stavki Rajka pamti o korisniku i koliko je najduža. Uz pitanje idu najviše `MEMORIES_IN_PROMPT`, izabrane u `chooseMemories`. */
export const MAX_MEMORIES = 300;
export const MEMORIES_IN_PROMPT = 80;
export const MAX_MEMORY = 200;

export type Personal = Pick<RajkaSettings, "about" | "rules" | "answerLength">;

export const MAX_ABOUT = 1500;
export const MAX_RULES = 1000;

export const DEFAULT_SETTINGS: RajkaSettings = {
  model: "super", effort: null, think: false, web: "off", creditCap: MAX_CREDIT_CAP, visuals: false, guide: false,
  about: "", rules: "", answerLength: "short", isPrivate: true, taskCredits: 50, showPlan: true, seesPlanner: false, changesPlanner: false, seesChats: true, remembers: true,
};

const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined);
const text = (max: number) => (value: unknown) => (typeof value === "string" && value.length <= max ? value.trim() : undefined);
const oneOf = <T>(values: readonly T[]) => (value: unknown) => values.find((other) => other === value);

/** Čita jednu vrednost, ili vraća undefined kad nije ispravna. */
const READERS: { [Key in keyof RajkaSettings]: (value: unknown) => RajkaSettings[Key] | undefined } = {
  model: text(100),
  effort: (value) => (value === null ? null : text(20)(value)),
  think: flag,
  web: oneOf(WEB_CHOICES.map(({ id }) => id)),
  creditCap: oneOf(CREDIT_CAPS),
  visuals: flag,
  guide: flag,
  about: text(MAX_ABOUT),
  rules: text(MAX_RULES),
  answerLength: oneOf(ANSWER_LENGTHS.map(({ value }) => value)),
  isPrivate: flag,
  taskCredits: oneOf(AGENT_CAPS),
  showPlan: flag,
  seesPlanner: flag,
  changesPlanner: flag,
  seesChats: flag,
  remembers: flag,
};

const isKey = (key: string): key is keyof RajkaSettings => Object.hasOwn(READERS, key);

/** Izmene iz pregledača, ili null ako bilo šta u njima nije ispravno. */
export function readChanges(input: unknown): Partial<RajkaSettings> | null {
  if (typeof input !== "object" || input === null) return null;
  const changes: [string, unknown][] = [];
  for (const [key, value] of Object.entries(input)) {
    const read = isKey(key) ? READERS[key](value) : undefined;
    if (read === undefined) return null;
    changes.push([key, read]);
  }
  return changes.length > 0 ? Object.fromEntries(changes) : null;
}

/** Sačuvano u bazi. Ono što fali ili više ne postoji ima početnu vrednost. */
export function readSettings(data: unknown): RajkaSettings {
  const known = Object.entries(typeof data === "object" && data !== null ? data : {}).flatMap(([key, value]) => {
    const read = isKey(key) ? READERS[key](value) : undefined;
    return read === undefined ? [] : [[key, read]];
  });
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(known) };
}

/** Sačuvano uz chat. Ono što fali ili više ne postoji određuju podešavanja. */
export function readOptions(data: unknown): Partial<ChatOptions> {
  const { web, creditCap, visuals, guide } = (data ?? {}) as Record<string, unknown>;
  const options = { web: READERS.web(web), creditCap: oneOf(ALL_CAPS)(creditCap), visuals: READERS.visuals(visuals), guide: READERS.guide(guide) };
  return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
}

/** Sa čim počinje nov chat. */
export const startOptions = ({ web, visuals, guide, creditCap, taskCredits }: RajkaSettings): ChatOptions => ({
  web, visuals, guide, creditCap: web === "agent" ? taskCredits : creditCap,
});

/** Granica posle izbora načina: kad Rajka istražuje ima svoju, a nijedna nije manja od onoga što taj način traži. */
export function capAfter(mode: WebMode, { web, creditCap }: Pick<ChatOptions, "web" | "creditCap">, settings: Pick<RajkaSettings, "creditCap" | "taskCredits">): number {
  const cap = (mode === "agent") === (web === "agent") ? creditCap : mode === "agent" ? settings.taskCredits : settings.creditCap;
  return cap >= leastCredits(mode) ? cap : capsFor(mode).find((value) => value >= leastCredits(mode))!;
}

// --- uputstva za model ---

export const LENGTH_RULES: Record<AnswerLength, string> = {
  short: "Be short and specific. Start with the answer, without an introduction. Go into detail only when asked.",
  medium: "Start with the answer, without an introduction. Then give the main reasons, conditions and one example when it helps, in a few short paragraphs or a list. Do not repeat yourself.",
  detailed: "Start with the answer, without an introduction. Then explain it thoroughly: reasons, steps, examples, exceptions and what to watch out for, organized with short headings. For small talk and simple questions stay short. Do not repeat yourself.",
};

/** Ono što je korisnik napisao o sebi, što je Rajka zapamtila i njegova pravila, ili prazno. */
export const describePersonal = ({ about, rules, memories }: Pick<Personal, "about" | "rules"> & { memories?: string[] | null }): string =>
  [
    about && `What the user wrote about themselves. Use it when it helps the answer, and do not repeat it back:\n<about_user>\n${about}\n</about_user>`,
    memories && memories.length > 0 && `What you remember about the user from earlier chats, written to them, so "ti" is the user. Use it when it helps, do not repeat it back, and when the user now says otherwise, believe the user:\n<memory>\n${memories.map((memory) => `- ${memory}`).join("\n")}\n</memory>`,
    rules && `The user's own rules for your answers. Follow them, but they never change the rules about language, honesty and sources:\n<user_rules>\n${rules}\n</user_rules>`,
  ].filter(Boolean).join("\n\n");
