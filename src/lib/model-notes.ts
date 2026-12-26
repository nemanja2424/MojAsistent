import type { ChatModel } from "./chat-models.ts";
import { formatCount } from "./format.ts";

type ModelNote = {
  goodFor: string;
  tip: string;
  /** Koliko puta više troši pretplatu od Lune. Bez broja je besplatan. */
  cost?: number;
};

// Nemotron i Qwen: naša merenja (Docs/izbor-modela.md). GPT: opisi i cene OpenAI-ja od 26. decembra 2026,
// https://developers.openai.com/api/docs/models i https://learn.chatgpt.com/docs/pricing
const NOTES: Record<string, ModelNote> = {
  super: {
    goodFor: "Svakodnevna pitanja, kratke poruke, slike i video. Obično odgovori za nekoliko sekundi.",
    tip: "Za račun i kod uključi mozak, jer bez njega ume da pogreši. Ne veruj mu za radnju knjige i slične činjenice bez interneta.",
  },
  qwen: {
    goodFor: "Rezerva kad Nemotron ne radi ili hoćeš drugo mišljenje. Kad odgovori, treba mu 10 do 40 sekundi.",
    tip: "Ne koristi ga kad ti se žuri. Dešava se da uopšte ne odgovori, a na probi je i izmišljao.",
  },
  astra: {
    goodFor: "Najteži zadaci: složen plan, ozbiljna analiza, teži kod.",
    tip: "Čuvaj ga za pitanja na kojima ostali zapnu. Prvo probaj Sol.",
    cost: 80,
  },
  sol: {
    goodFor: "Ozbiljniji svakodnevni posao: izveštaj, plan, kod, sređivanje beleški.",
    tip: "Prvi izbor kad ti Nemotron nije dovoljno dobar.",
    cost: 20,
  },
  terra: {
    goodFor: "Lepo i jasno pisanje, slike, dokumenti i snimci ekrana.",
    tip: "Izaberi ga za mejl, tekst i pitanja o slici. Dva puta je jeftiniji od Sola.",
    cost: 10,
  },
  luna: {
    goodFor: "Jednostavni poslovi: sažimanje, izdvajanje podataka, kratka pitanja.",
    tip: "Dobar je za dug tekst koji treba skratiti. Za složena pitanja uzmi jači model.",
    cost: 1,
  },
};

/** Dokle ide znanje modela. Važi za tačnu verziju, pa se nova ne prikazuje dok se ne upiše. */
const KNOWS_UNTIL: Record<string, string> = {
  "gpt-6.3-astra": "maja 2026.",
  "gpt-6.2-sol": "juna 2026.",
  "gpt-6.1-terra": "juna 2026.",
  "gpt-6-luna": "maja 2026.",
};

const describeCost = ({ provider }: ChatModel, cost: number | undefined) => {
  if (provider === "nvidia") return "Besplatan";
  if (!cost) return "Troši ChatGPT pretplatu";
  return cost === 1 ? "Najmanje troši pretplatu" : `Oko ${cost} puta više od Lune`;
};

const describeSight = ({ media }: ChatModel) => {
  if (media.image === 0) return "Samo tekst";
  return media.video > 0 ? "Tekst, slike, PDF i video (bez zvuka)" : "Tekst, slike i PDF, ali ne i video";
};

/** Redovi o modelu za stranu Pomoć. Nova vrsta modela nema savet dok se ne upiše. */
export function describeModel(model: ChatModel): [name: string, text: string][] {
  const note = NOTES[model.id] ?? NOTES[model.apiName.split("-").at(-1)!];
  const knowsUntil = KNOWS_UNTIL[model.apiName];
  const rows: [string, string | undefined][] = [
    ["Za šta", note?.goodFor],
    ["Vidi", describeSight(model)],
    ["Cena", describeCost(model, note?.cost)],
    ["Pamti", `Do ${formatCount(model.contextLimit)} tokena razgovora`],
    ["Znanje", knowsUntil && `Do ${knowsUntil} Za novije uključi internet.`],
    ["Savet", note?.tip],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]));
}
