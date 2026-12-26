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
  /** Dve-tri reči, jer u izboru stoji u istom redu sa imenom. */
  about: string;
  /** Često ne odgovori na vreme, pa u chatu piše da se čeka. */
  isUnreliable: boolean;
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
  about: "Brz, za svaki dan",
  isUnreliable: false,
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
    about: "Često pretrpan",
    isUnreliable: true,
    media: { ...MEDIA_LIMITS, video: 0 },
    contextLimit: 80_000,
  },
];

/** „GPT-6.3 Astra“ -> 6.3 i Astra */
const readVersion = (name: string) => {
  const [, version, family] = /^GPT-(\d+(?:\.\d+)?) (\S+)$/.exec(name) ?? [];
  return family ? { version: Number(version), family } : null;
};

/** Od svake vrste najnovija verzija, a ostalo su starije. Model čije ime nije takvo je uvek među najnovijima. */
export function splitModels(models: ChatModel[]): { newest: ChatModel[]; older: ChatModel[] } {
  const latest = new Map<string, number>();
  for (const { name } of models) {
    const read = readVersion(name);
    if (read) latest.set(read.family, Math.max(read.version, latest.get(read.family) ?? 0));
  }
  const isNewest = ({ name }: ChatModel) => {
    const read = readVersion(name);
    return !read || read.version === latest.get(read.family);
  };
  return { newest: models.filter(isNewest), older: models.filter((model) => !isNewest(model)) };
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
