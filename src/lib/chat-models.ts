import { MEDIA_LIMITS, type MediaLimits } from "./chat-memory";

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
  /** Koliko ChatGPT model razmišlja kad je to isključeno i kad je uključeno. */
  efforts?: { quick?: string; think?: string };
};

/** Toliko sekundi model ima da počne da odgovara. */
export const FIRST_WORD_SECONDS = 30;

/** Glavni model: on uvek daje i imena chatovima i pravi sažetke. */
export const MAIN_MODEL: ChatModel = {
  id: "super",
  provider: "nvidia",
  label: "Nemotron",
  name: "Nemotron 3.5 Super VL",
  apiName: "nvidia/nemotron-3.5-super-vl-120b-a12b",
  about: "Brz, za svakodnevna pitanja. Gleda slike, PDF i video.",
  warning: null,
  media: MEDIA_LIMITS,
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
    warning: `Moguće je da neće raditi, jer je servis često pretrpan. Ako ne počne da odgovara za ${FIRST_WORD_SECONDS} sekundi, čekanje se prekida.`,
    media: { ...MEDIA_LIMITS, video: 0 },
  },
];

/** Nepoznat ili izbačen model zamenjuje glavni. */
export const findModel = (id: unknown, models: ChatModel[]): ChatModel => models.find((model) => model.id === id) ?? MAIN_MODEL;
