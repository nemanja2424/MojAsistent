/** Koliko razgovora Rajka drži pred sobom, i kad ga sažima. Model prima više, ali je tada sporiji. */
export const CONTEXT_LIMIT = 80_000;
export const SUMMARIZE_AT = CONTEXT_LIMIT * 0.8;
/** Ovoliko poslednjih tokena ostaje od reči do reči. */
const KEEP_TOKENS = 20_000;
/** Bar ovoliko poslednjih pitanja se ne sažima, ni kad je uz njih velik fajl. */
const KEEP_QUESTIONS = 2;
/** Dotle se stiže samo ako sažimanje stalno ne uspeva; tada se izostavljaju najstarije poruke. */
const HARD_LIMIT = CONTEXT_LIMIT * 2;
export const MAX_SUMMARY = 8000;

/** Izmereno na srpskom: oko 2,7 znakova po tokenu. Tačan broj stiže tek uz odgovor. */
export const estimateTokens = (characters: number) => Math.ceil(characters / 2.7);

type Sized = { role: "user" | "assistant"; tokens: number };

/** Indeks prve poruke koja ostaje od reči do reči. Uvek je to pitanje; 0 znači da nema šta da se sažme. */
export function keepFrom(turns: Sized[]): number {
  let start = 0;
  let tokens = 0;
  let questions = 0;
  for (let index = turns.length - 1; index >= 0; index--) {
    tokens += turns[index].tokens;
    if (turns[index].role !== "user") continue;
    if (tokens > KEEP_TOKENS && questions >= KEEP_QUESTIONS) break;
    start = index;
    questions += 1;
  }
  return start;
}

/** Bez najstarijih poruka, ako je razgovor prevelik i za sam model. Poslednje pitanje uvek ostaje. */
export function dropOverflow<T extends Sized>(turns: T[]): T[] {
  let tokens = turns.reduce((sum, turn) => sum + turn.tokens, 0);
  let start = 0;
  while (start < turns.length - 1 && (tokens > HARD_LIMIT || turns[start].role === "assistant")) {
    tokens -= turns[start].tokens;
    start += 1;
  }
  return turns.slice(start);
}

/** Dugačak odgovor ili fajl za sažimanje: činjenice o korisniku su uglavnom u pitanjima. */
export const shorten = (text: string, start = 600, end = 250) =>
  text.length > start + end + 50 ? `${text.slice(0, start)} […] ${text.slice(-end)}` : text;
