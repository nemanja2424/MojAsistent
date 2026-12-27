import type { ChatKind } from "./talk-text.ts";

// Granicu ima svaki model svoju (`contextLimit` u chat-models.ts), a ovde je šta iz nje sledi.

/** „Sve“ i kanali se nikad ne završavaju, pa se stariji deo sažima ranije, da svako pitanje ne nosi mesece razgovora. */
const THREAD_LIMIT = 40_000;
export const limitFor = (kind: ChatKind, contextLimit: number) => (kind === "chat" ? contextLimit : Math.min(contextLimit, THREAD_LIMIT));

/** Od ovoliko tokena stariji deo razgovora se sažima. */
export const summarizeAt = (contextLimit: number) => contextLimit * 0.8;
/** Ovoliko poslednjih tokena ostaje od reči do reči. */
const keepTokens = (contextLimit: number) => Math.max(20_000, contextLimit / 5);
/** Duži razgovor dobija i duži sažetak. */
export const summaryWords = (kind: ChatKind, contextLimit: number) => (kind !== "chat" || contextLimit > 80_000 ? 800 : 450);
/** Bar ovoliko poslednjih pitanja se ne sažima, ni kad je uz njih velik fajl. */
const KEEP_QUESTIONS = 2;
/**
 * Dotle se stiže kad sažimanje stalno ne uspeva, ili kad se dug razgovor nastavi modelom sa manjom granicom.
 * Tada se za taj odgovor izostavljaju najstarije poruke. Nijedan model ne prima mnogo više od 250.000.
 */
const hardLimit = (contextLimit: number) => Math.min(contextLimit * 2, 250_000);
export const MAX_SUMMARY = 12_000;

/** Izmereno na srpskom: oko 2,7 znakova po tokenu. Tačan broj stiže tek uz odgovor. */
export const estimateTokens = (characters: number) => Math.ceil(characters / 2.7);

type Sized = { role: "user" | "assistant"; tokens: number };

/** Indeks prve poruke koja ostaje od reči do reči. Uvek je to pitanje; 0 znači da nema šta da se sažme. */
export function keepFrom(turns: Sized[], contextLimit: number): number {
  let start = 0;
  let tokens = 0;
  let questions = 0;
  for (let index = turns.length - 1; index >= 0; index--) {
    tokens += turns[index].tokens;
    if (turns[index].role !== "user") continue;
    if (tokens > keepTokens(contextLimit) && questions >= KEEP_QUESTIONS) break;
    start = index;
    questions += 1;
  }
  return start;
}

/** Bez najstarijih poruka, ako je razgovor prevelik i za sam model. Poslednje pitanje uvek ostaje. */
export function dropOverflow<T extends Sized>(turns: T[], contextLimit: number): T[] {
  let tokens = turns.reduce((sum, turn) => sum + turn.tokens, 0);
  let start = 0;
  while (start < turns.length - 1 && (tokens > hardLimit(contextLimit) || turns[start].role === "assistant")) {
    tokens -= turns[start].tokens;
    start += 1;
  }
  return turns.slice(start);
}

/** Dugačak odgovor ili fajl za sažimanje: činjenice o korisniku su uglavnom u pitanjima. */
export const shorten = (text: string, start = 600, end = 250) =>
  text.length > start + end + 50 ? `${text.slice(0, start)} […] ${text.slice(-end)}` : text;

type MediaFile = { id: string; kind: string; pages: { number: number; hasImage: boolean }[] };
/** Koliko slika (i strana) i video snimaka ide modelu u jednom zahtevu. */
export type MediaLimits = { image: number; video: number };
export const MEDIA_LIMITS: MediaLimits = { image: 12, video: 1 };

export const mediaKey = (fileId: string, page = 0) => `${fileId}/${page}`;

/** Šta model stvarno vidi: najnoviji prilozi imaju prednost, a u jednom PDF-u prve strane. */
export function visibleMedia(turns: { files: MediaFile[] }[], limits: MediaLimits): Set<string> {
  const visible = new Set<string>();
  const left = { ...limits };
  for (const { files } of turns.toReversed()) {
    for (const { id, kind, pages } of files) {
      if (kind === "video" && left.video-- > 0) visible.add(mediaKey(id));
      if (kind === "image" && left.image-- > 0) visible.add(mediaKey(id));
      for (const page of pages) if (page.hasImage && left.image-- > 0) visible.add(mediaKey(id, page.number));
    }
  }
  return visible;
}
