import "server-only";
import { db } from "./db";
import { RajkaError } from "./rajka-error";
import { readPage, type Page, type Search } from "./search-text";
import { toSources } from "./sources";

// Pretraga interneta za NVIDIA modele. ChatGPT modeli pretražuju preko OpenAI-ja i ovde se ne broje.
// Besplatno je 1.000 kredita mesečno, a obična pretraga troši jedan. Broje se pre slanja, i preko granice se ništa ne šalje.

const FREE_MONTHLY = 1000;
/** Malo ispod besplatnog, da brojanje nikad ne kasni za njihovim. */
const STOP_MONTHLY = 950;
const TIMEOUT = 20_000;
const MAX_PAGES = 6;

/** Potrošeno je sve za ovaj mesec. */
export class SearchLimitError extends Error {}

/** Zauzima jednu pretragu u jednom upitu, pa ni istovremena pitanja ne mogu da pređu granicu. */
async function reserve(): Promise<boolean> {
  const { rowCount } = await db().query(
    `INSERT INTO search_usage AS u (month, searches) VALUES (date_trunc('month', now() AT TIME ZONE 'UTC')::date, 1)
     ON CONFLICT (month) DO UPDATE SET searches = u.searches + 1 WHERE u.searches < $1`,
    [STOP_MONTHLY],
  );
  return rowCount === 1;
}

export type SearchUsage = { month: number; monthLimit: number; monthStop: number };

/** Potrošnja u ovom mesecu, ili null ako pretraga nije podešena. */
export async function getSearchUsage(): Promise<SearchUsage | null> {
  if (!process.env.TAVILY_API_KEY) return null;
  const { rows } = await db().query<{ searches: number }>(
    "SELECT searches FROM search_usage WHERE month = date_trunc('month', now() AT TIME ZONE 'UTC')::date",
  );
  return { month: rows[0]?.searches ?? 0, monthLimit: FREE_MONTHLY, monthStop: STOP_MONTHLY };
}

type Result = { url?: unknown; title?: unknown; content?: unknown; raw_content?: unknown; published_date?: unknown };

const asText = (value: unknown) => (typeof value === "string" ? value : "");

export async function searchWeb({ query, isLocal, time }: Search, stop: AbortSignal): Promise<Page[]> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) throw new RajkaError("Pretraga interneta nije podešena. Nedostaje TAVILY_API_KEY u .env.local. Bez nje isključi globus.");
  // I neuspela pretraga ostaje ubrojana: bolje da brojač pokaže više nego manje.
  if (!(await reserve())) throw new SearchLimitError("Naša granica za ovaj mesec je dostignuta.");

  const isNews = time !== "any" && time !== "now";
  const body = {
    query,
    search_depth: "basic",
    max_results: MAX_PAGES,
    include_raw_content: "markdown",
    include_published_date: true,
    // Zemlja ne može uz „news“, pa se domaće vesti traže kao obična pretraga sa ograničenim vremenom.
    ...(isLocal ? { country: "serbia", language: "sr" } : { topic: isNews ? "news" : "general" }),
    ...(isNews && { time_range: time }),
  };
  const signal = AbortSignal.any([stop, AbortSignal.timeout(TIMEOUT)]);
  const send = (extra: object) =>
    fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ ...body, ...extra }),
      signal,
    });

  let response = await send(time === "now" ? { max_age_hours: 24 } : {});
  // Sveže strane na besplatnom pristupu nekad ne stižu, pa se tada uzimaju sačuvane.
  if (response.status === 434) response = await send({});
  if (!response.ok) {
    const reason = (await response.text()).slice(0, 300);
    if (response.status === 401) throw new RajkaError("Tavily ne prihvata ključ. Proveri TAVILY_API_KEY.");
    if (response.status === 432 || response.status === 433) throw new SearchLimitError(reason);
    throw new Error(`Tavily: ${response.status} ${reason}`);
  }
  const { results = [] } = (await response.json()) as { results?: Result[] };
  return results.flatMap((result) => {
    const [source] = toSources([result]);
    const text = readPage(asText(result.content), asText(result.raw_content));
    return source && text ? [{ ...source, text, published: asText(result.published_date) || null }] : [];
  });
}
