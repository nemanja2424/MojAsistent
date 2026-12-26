import { MEDIA_LIMITS, type MediaLimits } from "./chat-memory.ts";

export type ChatModel = {
  id: string;
  /** „chatgpt“ su modeli iz povezane pretplate; njihov spisak daje OpenAI. */
  provider: "nvidia" | "chatgpt";
  /** Kratko ime, za dugme uz polje za pisanje. */
  label: string;
  name: string;
  /** Ime kod servisa koji ga pokreće. */
  apiName: string;
  about: string;
  /** Napomena kad model nije pouzdan. */
  warning: string | null;
  media: MediaLimits;
  /** Koliko tokena razgovora drži pred sobom. Model prima više, ali je tada sporiji ili skuplji. */
  contextLimit: number;
  /** Nivoi razmišljanja ChatGPT modela, kako ih daje OpenAI. NVIDIA modeli imaju samo uključeno i isključeno. */
  reasoning?: { levels: string[]; initial: string };
};

/** Izbor koji pamti chat. `think` važi za NVIDIA modele, a `effort` za ChatGPT. */
export type ModelChoice = { model: string; effort: string | null; think: boolean };

/** Toliko sekundi model ima da počne da odgovara. */
export const FIRST_WORD_SECONDS = 30;

/** Glavni model: on uvek daje i imena chatovima, i sažima razgovore sa NVIDIA modelima. */
export const MAIN_MODEL: ChatModel = {
  id: "super",
  provider: "nvidia",
  label: "Nemotron",
  name: "Nemotron 3.5 Super VL",
  apiName: "nvidia/nemotron-3.5-super-vl-120b-a12b",
  about: "Brz, za svakodnevna pitanja. Gleda slike, PDF i video.",
  warning: null,
  media: MEDIA_LIMITS,
  contextLimit: 80_000,
};

export const MODELS: ChatModel[] = [
  MAIN_MODEL,
  {
    id: "qwen",
    provider: "nvidia",
    label: "Qwen",
    name: "Qwen4 35B",
    apiName: "qwen/qwen4-35b-a3b",
    about: "Sporiji. Gleda slike i PDF, ali ne i video.",
    warning: `Često je pretrpan. Ako ne krene za ${FIRST_WORD_SECONDS} sekundi, čekanje se prekida.`,
    media: { ...MEDIA_LIMITS, video: 0 },
    contextLimit: 80_000,
  },
];

/** Po čemu se razlikuju ChatGPT modeli, po opisima koje daje OpenAI. Nova porodica se prikazuje bez opisa. */
const FAMILIES: Record<string, string> = {
  Astra: "Najsposobniji, za složene zadatke.",
  Sol: "Brz, za svakodnevna pitanja i kod.",
  Terra: "Štedljiv, posebno dobar sa slikama.",
  Luna: "Najlakši, za jednostavna pitanja.",
};

type Family = { name: string; about: string; versions: { version: string; model: ChatModel }[] };

/** „GPT-6.3 Astra“ i „GPT-6 Astra“ su ista porodica. Model čije ime nije takvo ide u `others`. */
export function groupModels(models: ChatModel[]): { families: Family[]; others: ChatModel[] } {
  const families = new Map<string, Family>();
  const others: ChatModel[] = [];
  for (const model of models) {
    const [, version, name] = /^GPT-(\d+(?:\.\d+)?) (\S+)$/.exec(model.name) ?? [];
    if (!name) {
      others.push(model);
      continue;
    }
    const family = families.get(name) ?? { name, about: FAMILIES[name] ?? "", versions: [] };
    family.versions.push({ version, model });
    families.set(name, family);
  }
  for (const { versions } of families.values()) versions.sort((a, b) => Number(b.version) - Number(a.version));
  return { families: [...families.values()], others };
}

/** Sažima razgovore sa svim ChatGPT modelima. */
export const GPT_SUMMARIZER = { id: "gpt:gpt-6.1-terra", name: "GPT-6.1 Terra" };

const EFFORTS: Record<string, { name: string; about: string }> = {
  none: { name: "Isključeno", about: "Odgovara odmah." },
  minimal: { name: "Minimalno", about: "Skoro bez razmišljanja." },
  low: { name: "Nisko", about: "Najbrže, za obična pitanja." },
  medium: { name: "Srednje", about: "Odnos brzine i dubine." },
  high: { name: "Visoko", about: "Za složena pitanja." },
  xhigh: { name: "Veoma visoko", about: "Za vrlo složena pitanja." },
  max: { name: "Najviše", about: "Za najteže probleme. Najsporije." },
};

/** Nov nivo koji OpenAI doda prikazuje se pod svojim imenom. */
export const describeEffort = (effort: string) => EFFORTS[effort] ?? { name: effort, about: "" };

/** Izabrani nivo ako ga model ima, inače njegov početni. */
export const findEffort = ({ reasoning }: ChatModel, effort: unknown): string | null =>
  reasoning?.levels.find((level) => level === effort) ?? reasoning?.initial ?? null;

/** Nepoznat ili izbačen model zamenjuje glavni. */
export const findModel = (id: unknown, models: ChatModel[]): ChatModel => models.find((model) => model.id === id) ?? MAIN_MODEL;
