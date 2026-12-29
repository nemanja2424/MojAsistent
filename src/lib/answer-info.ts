import { isDocsCall } from "./docs-info.ts";
import type { PlannerRef } from "./planner-refs.ts";
import type { WebMode } from "./web-modes.ts";

// Podaci o tome kako je odgovor nastao. Sve beleži kod dok odgovor nastaje, a ništa ne piše model.

/** Tokeni jednog poziva modela. `reasoning` je deo izlaza, a `cached` deo ulaza. */
export type Tokens = { input: number; output: number; reasoning: number; cached: number };

/** Jedan pogled u obaveze ili navike. */
export type PlannerCall = {
  /** Koji put zaredom traži za isti odgovor. */
  round: number;
  /** Alat i polja tačno kako ih je model popunio. */
  asked: string;
  /** Kako je aplikacija to razumela. Prazno kad obrazac nije ispravan. */
  name: string;
  /** Šta je aplikacija izostavila iz obrasca, jer nije bilo u pitanju. */
  ignored: string[];
  /** Broj nađenih obaveza, grupa ili navika; null posle greške i za ASI Docs, gde se ne broji. */
  found: number | null;
  problem: string;
  ms: number;
  /** Samo za izmenu: šta je aplikacija uradila. */
  result?: string;
};
export type PlannerLog = {
  isShared: boolean;
  /** Model koji odgovara sam poziva alate. Inače se pre odgovora bira šta treba. */
  isDirect: boolean;
  /** Izbor pre odgovora nije uspeo. */
  isBroken: boolean;
  calls: PlannerCall[];
  /** Šta je sve dala modelu. Ne šalje se pregledaču, nego se svakom nalogu nađe ono što sme da vidi (`ChatMessage.refs`). */
  refs?: PlannerRef[];
};

export type AnswerLog = {
  /** Pored samog odgovora, i izbor pretrage i ispravka prikaza su posebni pozivi. */
  calls: Tokens[];
  /** Tavily krediti */
  credits: number;
  /** Imena Tavily ključeva. Više od jednog je samo kad Tavily neki odbije. */
  keys: string[];
  /** Šta je traženo ili otvoreno na internetu. */
  lookups: string[];
  /** null kad obaveze i navike nisu bile dostupne. */
  planner: PlannerLog | null;
};

export type AnswerInfo = Tokens & {
  model: string;
  provider: "nvidia" | "chatgpt";
  think: boolean;
  /** Nivo razmišljanja ChatGPT modela */
  effort: string | null;
  visuals: boolean;
  /** Stariji odgovori ga nemaju. */
  guide?: boolean;
  web: WebMode;
  calls: number;
  credits: number;
  /** Stariji odgovori ga nemaju. */
  keys?: string[];
  lookups: string[];
  /** Šta je gledala u obavezama i navikama. Stariji odgovori ovo dvoje nemaju. */
  looks?: string[];
  planner?: PlannerLog | null;
  /** Do prve reči; null ako nije stigla. */
  firstWordMs: number | null;
  totalMs: number;
};

export const newLog = (): AnswerLog => ({ calls: [], credits: 0, keys: [], lookups: [], planner: null });

/** Nov poziv u evidenciji. Vraća zapis koji se menja kako potrošnja stiže. */
export function logCall(log: AnswerLog | undefined): Tokens {
  const call = { input: 0, output: 0, reasoning: 0, cached: 0 };
  log?.calls.push(call);
  return call;
}

const MAX_LOOKUPS = 20;

export function summarizeLog({ calls, credits, keys, lookups, planner }: AnswerLog) {
  const sum = (key: keyof Tokens) => calls.reduce((total, call) => total + call[key], 0);
  return {
    input: sum("input"),
    output: sum("output"),
    reasoning: sum("reasoning"),
    cached: sum("cached"),
    // Prekinut poziv nema potrošnju, pa se i ne broji.
    calls: calls.filter(({ input }) => input > 0).length,
    credits,
    keys: [...new Set(keys)],
    lookups: [...new Set(lookups.map((lookup) => lookup.trim().slice(0, 300)).filter(Boolean))].slice(0, MAX_LOOKUPS),
    looks: [...new Set(planner?.calls.filter(({ name, result, problem }) => (isDocsCall(name) ? !problem : result === undefined)).map(({ name }) => name).filter(Boolean))],
    planner,
  };
}

/** 8400 -> "8,4 s", 125000 -> "2 min 5 s" */
export function formatDuration(ms: number): string {
  if (ms < 59_950) return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
