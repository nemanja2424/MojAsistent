import type { WebMode } from "./web-modes.ts";

// Podaci o tome kako je odgovor nastao. Sve beleži kod dok odgovor nastaje, a ništa ne piše model.

/** Tokeni jednog poziva modela. `reasoning` je deo izlaza, a `cached` deo ulaza. */
export type Tokens = { input: number; output: number; reasoning: number; cached: number };

export type AnswerLog = {
  /** Pored samog odgovora, i izbor pretrage i ispravka prikaza su posebni pozivi. */
  calls: Tokens[];
  /** Tavily krediti */
  credits: number;
  /** Imena Tavily ključeva. Više od jednog je samo kad Tavily neki odbije. */
  keys: string[];
  /** Šta je traženo ili otvoreno na internetu. */
  lookups: string[];
};

export type AnswerInfo = Tokens & {
  model: string;
  provider: "nvidia" | "chatgpt";
  think: boolean;
  /** Nivo razmišljanja ChatGPT modela */
  effort: string | null;
  visuals: boolean;
  web: WebMode;
  calls: number;
  credits: number;
  /** Stariji odgovori ga nemaju. */
  keys?: string[];
  lookups: string[];
  /** Do prve reči; null ako nije stigla. */
  firstWordMs: number | null;
  totalMs: number;
};

export const newLog = (): AnswerLog => ({ calls: [], credits: 0, keys: [], lookups: [] });

/** Nov poziv u evidenciji. Vraća zapis koji se menja kako potrošnja stiže. */
export function logCall(log: AnswerLog | undefined): Tokens {
  const call = { input: 0, output: 0, reasoning: 0, cached: 0 };
  log?.calls.push(call);
  return call;
}

const MAX_LOOKUPS = 20;

export function summarizeLog({ calls, credits, keys, lookups }: AnswerLog) {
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
  };
}

/** 8400 -> "8,4 s", 125000 -> "2 min 5 s" */
export function formatDuration(ms: number): string {
  if (ms < 59_950) return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
