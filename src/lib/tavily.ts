import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import type { AnswerLog } from "./answer-info";
import { db } from "./db";
import { RajkaError } from "./rajka-error";
import { readPage, titleOf, type Page, type Search } from "./search-text";
import { toSources } from "./sources";
import { crawlCredits, mapCredits, WEB_CREDITS, WEB_LIMITS } from "./web-modes";

// Internet za NVIDIA modele. ChatGPT modeli pretražuju preko OpenAI-ja i ovde se ne broje.
// Svaki ključ ima 1.000 besplatnih kredita mesečno i svoj brojač. Najveća moguća cena se zauzme pre slanja, a posle se upiše stvarna.

const API_URL = "https://api.tavily.com";
/** Za jedan ključ */
const FREE_MONTHLY = 1000;
/** Malo ispod besplatnog, da brojanje nikad ne kasni za njihovim. */
const STOP_MONTHLY = 980;

/** U .env.local: TAVILY_API_KEY_ime. Ispred imena može da stoji redni broj, npr. TAVILY_API_KEY_1_ime. */
const KEY_PREFIX = "TAVILY_API_KEY_";
/** Ključ koji Tavily odbije preskače se ovoliko, pa se ponovo proba. */
const BLOCK_TIME = 60 * 60_000;

/** Koliko odgovor čeka na istraživanje. */
export const RESEARCH_WAIT = { research: 240_000, deep: 600_000 };
/** Istraživanje se prati i kad ga odgovor više ne čeka, da bi se upisalo koliko je potrošilo. */
const RESEARCH_TIMEOUT = 900_000;
const RESEARCH_POLL = 5000;

/** Nema dovoljno kredita za ovaj mesec. */
export class CreditLimitError extends Error {}

class TavilyError extends Error {
  constructor(readonly status: number, reason: string) {
    super(`Tavily: ${status} ${reason}`);
  }
}

/** Odbijen je ključ, a ne zahtev, pa može da se proba drugi. */
class KeyError extends Error {
  constructor(readonly status: number, reason: string) {
    super(`Tavily: ${status} ${reason}`);
  }
}

type Key = { name: string; value: string };

const getKeys = (): Key[] =>
  Object.entries(process.env)
    .filter(([variable, value]) => variable.startsWith(KEY_PREFIX) && value?.trim())
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([variable, value]) => ({ name: variable.slice(KEY_PREFIX.length).replace(/^\d+_/, ""), value: value!.trim() }));

// globalThis, jer podešavanja i chat ne dele uvek isti primerak ovog fajla.
const globalForTavily = globalThis as unknown as { tavilyBlocked?: Map<string, { problem: string; until: number }> };
/** Odbijeni ključevi, po vrednosti, da zamenjen ključ odmah proradi. */
const blocked = (globalForTavily.tavilyBlocked ??= new Map());

const findProblem = ({ value }: Key): string | null => {
  const block = blocked.get(value);
  return block && block.until > Date.now() ? block.problem : null;
};

/** Potrošeno u ovom mesecu, po imenu ključa. */
async function readCredits(): Promise<Map<string, number>> {
  const { rows } = await db().query<{ key_name: string; credits: number }>(
    "SELECT key_name, credits FROM search_usage WHERE month = date_trunc('month', now() AT TIME ZONE 'UTC')::date",
  );
  return new Map(rows.map(({ key_name, credits }) => [key_name, credits]));
}

/** Ključ koji je najmanje potrošio, pa se svi troše ravnomerno. */
async function chooseKey(): Promise<Key> {
  const credits = await readCredits();
  const keys = getKeys();
  const working = keys.filter((key) => !findProblem(key));
  const used = ({ name }: Key) => credits.get(name) ?? 0;
  return (working.length > 0 ? working : keys).reduce((best, key) => (used(key) < used(best) ? key : best));
}

/** Ključ svakog pitanja. Sledeći se uzima tek kad se ovaj potroši ili ga Tavily odbije. */
const chosen = new WeakMap<AnswerLog, Promise<Key>>();

/** Zauzima kredite u jednom upitu, pa ni istovremena pitanja ne mogu da pređu granicu. Vraća funkciju koja upisuje stvarnu cenu. */
async function reserve(key: Key, count: number, log: AnswerLog): Promise<(actual: unknown) => Promise<void>> {
  const { rows } = await db().query<{ month: string }>(
    `INSERT INTO search_usage AS u (month, key_name, credits) VALUES (date_trunc('month', now() AT TIME ZONE 'UTC')::date, $3, $1::int)
     ON CONFLICT (month, key_name) DO UPDATE SET credits = u.credits + excluded.credits WHERE u.credits + excluded.credits <= $2::int
     RETURNING month::text`,
    [count, STOP_MONTHLY, key.name],
  );
  if (rows.length === 0) throw new CreditLimitError(`Nema ${count} slobodnih kredita za ovaj mesec.`);
  log.credits += count;
  return async (actual) => {
    if (typeof actual !== "number" || !Number.isFinite(actual) || actual === count) return;
    log.credits += Math.ceil(actual) - count;
    await db().query("UPDATE search_usage SET credits = greatest(credits + $1::int, 0) WHERE month = $2::date AND key_name = $3", [
      Math.ceil(actual) - count, rows[0].month, key.name,
    ]);
  };
}

export type KeyUsage = { name: string; used: number; limit: number; stop: number; problem: string | null };
export type SearchUsage = { month: number; monthLimit: number; monthStop: number; keys: KeyUsage[] };

/** Potrošnja u ovom mesecu, ili null ako pretraga nije podešena. */
export async function getSearchUsage(): Promise<SearchUsage | null> {
  const found = getKeys();
  if (found.length === 0) return null;
  const credits = await readCredits();
  const keys = found.map((key) => ({
    name: key.name, used: credits.get(key.name) ?? 0, limit: FREE_MONTHLY, stop: STOP_MONTHLY, problem: findProblem(key),
  }));
  return {
    month: keys.reduce((sum, { used }) => sum + used, 0),
    monthLimit: keys.length * FREE_MONTHLY,
    monthStop: keys.length * STOP_MONTHLY,
    keys,
  };
}

async function request(path: string, body: object | null, key: Key, signal: AbortSignal): Promise<Record<string, unknown>> {
  const response = await fetch(`${API_URL}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key.value}` },
    body: body && JSON.stringify(body),
    signal,
  });
  if (response.ok) return response.json();
  const reason = (await response.text()).slice(0, 300);
  if ([401, 432, 433].includes(response.status)) throw new KeyError(response.status, reason);
  throw new TavilyError(response.status, reason);
}

/** Zauzme kredite i pošalje. Ako Tavily odbije ključ, proba sledeći. Odbijen zahtev se ne naplaćuje, a prekinut ostaje ubrojan: bolje više nego manje. */
async function spend(path: string, body: object, credits: number, log: AnswerLog, signal: AbortSignal) {
  const keyCount = getKeys().length;
  if (keyCount === 0) {
    throw new RajkaError("Internet nije podešen. Nedostaje TAVILY_API_KEY_ime u .env.local. Bez njega isključi internet u meniju globusa.");
  }
  for (let attempt = 1; ; attempt++) {
    const choice = chosen.get(log) ?? chooseKey();
    chosen.set(log, choice);
    const key = await choice;
    let settle: Awaited<ReturnType<typeof reserve>>;
    try {
      settle = await reserve(key, credits, log);
    } catch (error) {
      if (!(error instanceof CreditLimitError) || attempt >= keyCount) throw error;
      if (chosen.get(log) === choice) chosen.delete(log);
      continue;
    }
    log.keys.push(key.name);
    try {
      const data = await request(path, body, key, signal);
      blocked.delete(key.value);
      return { data, settle, key };
    } catch (error) {
      const isKeyRefused = error instanceof KeyError;
      if (isKeyRefused || (error instanceof TavilyError && error.status < 500)) await settle(0);
      if (!isKeyRefused) throw error;
      console.error(`Tavily ključ ${key.name}:`, error.message);
      const isInvalid = error.status === 401;
      const problem = isInvalid ? "Tavily ne prihvata ovaj ključ. Proveri ga u .env.local." : "Tavily javlja da su krediti ovog ključa potrošeni.";
      blocked.set(key.value, { problem, until: Date.now() + BLOCK_TIME });
      if (attempt >= keyCount) {
        throw isInvalid ? new RajkaError("Tavily ne prihvata ključ. Proveri ključeve u .env.local.") : new CreditLimitError(error.message);
      }
      // Istovremene pretrage istog pitanja prelaze zajedno: ključ menja samo prva koja je odbijena.
      if (chosen.get(log) === choice) chosen.delete(log);
    }
  }
}

async function call(path: string, body: object, credits: number, timeout: number, log: AnswerLog, stop: AbortSignal) {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(timeout)]);
  const { data, settle } = await spend(path, { ...body, include_usage: true }, credits, log, signal);
  // Kod strana je cena nekad 0, jer Tavily naplaćuje tek svaku petu ili desetu.
  await settle((data.usage as { credits?: unknown } | undefined)?.credits);
  return data;
}

type Result = { url?: unknown; title?: unknown; content?: unknown; raw_content?: unknown; published_date?: unknown };

const asText = (value: unknown) => (typeof value === "string" ? value : "");
const asList = <T>(value: unknown): T[] => (Array.isArray(value) ? value : []);

/** Strana, ili ništa ako adresa nije obična veb adresa. */
function toPage(url: unknown, title: unknown, text: string, published: unknown = null): Page[] {
  const [source] = toSources([{ url, title }]);
  return source ? [{ ...source, text, published: asText(published) || null }] : [];
}

export async function searchWeb(
  { query, isLocal, time }: Search,
  depth: "search" | "advanced",
  log: AnswerLog,
  stop: AbortSignal,
): Promise<Page[]> {
  const isNews = time !== "any" && time !== "now";
  const body = {
    query,
    search_depth: depth === "advanced" ? "advanced" : "basic",
    max_results: WEB_LIMITS.resultsPerSearch,
    include_raw_content: "markdown",
    include_published_date: true,
    // Zemlja ne može uz „news“, pa se domaće vesti traže kao obična pretraga sa ograničenim vremenom.
    ...(isLocal ? { country: "serbia", language: "sr" } : { topic: isNews ? "news" : "general" }),
    ...(isNews && { time_range: time }),
  };
  const send = (extra: object) => call("/search", { ...body, ...extra }, WEB_CREDITS[depth], 30_000, log, stop);
  let data;
  try {
    data = await send(time === "now" ? { max_age_hours: 24 } : {});
  } catch (error) {
    // Sveže strane na besplatnom pristupu nekad ne stižu, pa se tada uzimaju sačuvane.
    if (!(error instanceof TavilyError && error.status === 434)) throw error;
    data = await send({});
  }
  return asList<Result>(data.results).flatMap((result) => {
    const text = readPage(asText(result.content), asText(result.raw_content));
    return text ? toPage(result.url, result.title, text, result.published_date) : [];
  });
}

/** Toliko teksta dele svi pročitani linkovi. */
const LINKS_LENGTH = 40_000;

export async function readLinks(urls: string[], log: AnswerLog, stop: AbortSignal): Promise<Page[]> {
  const data = await call("/extract", { urls, include_published_date: true, timeout: 30 }, WEB_CREDITS.extract, 40_000, log, stop);
  const length = Math.floor(LINKS_LENGTH / urls.length);
  return [
    ...asList<Result>(data.results).flatMap(({ url, raw_content, published_date }) => {
      const raw = asText(raw_content);
      return toPage(url, titleOf(asText(url), raw), readPage("", raw, length) || "This page has no readable text.", published_date);
    }),
    ...asList<Result>(data.failed_results).flatMap(({ url }) => toPage(url, "", "This page could not be opened.")),
  ];
}

const SITE_OPTIONS = { max_depth: 2, allow_external: false, timeout: 60 };
const SITE_TIMEOUT = 70_000;

export async function mapSite(url: string, limit: number, log: AnswerLog, stop: AbortSignal): Promise<Page[]> {
  const data = await call("/map", { ...SITE_OPTIONS, url, limit }, mapCredits(limit), SITE_TIMEOUT, log, stop);
  return asList(data.results).flatMap((found) => toPage(found, titleOf(asText(found)), ""));
}

export async function crawlSite(
  url: string,
  instructions: string,
  limit: number,
  log: AnswerLog,
  stop: AbortSignal,
): Promise<Page[]> {
  const body = { ...SITE_OPTIONS, url, instructions, limit, chunks_per_source: 5 };
  const data = await call("/crawl", body, crawlCredits(limit), SITE_TIMEOUT, log, stop);
  return asList<Result>(data.results).flatMap(({ url: found, raw_content }) => {
    const raw = asText(raw_content);
    const text = readPage("", raw, 4000);
    return text ? toPage(found, titleOf(asText(found), raw), text) : [];
  });
}

export type Research = { report: string; pages: Page[] };

async function followResearch(id: string, key: Key, settle: (actual: unknown) => Promise<void>): Promise<Research> {
  const signal = AbortSignal.timeout(RESEARCH_TIMEOUT);
  while (true) {
    await sleep(RESEARCH_POLL, undefined, { signal });
    let data;
    try {
      data = await request(`/research/${encodeURIComponent(id)}?include_usage=true`, null, key, signal);
    } catch (error) {
      // Kratak zastoj kod njih ne prekida istraživanje koje je već plaćeno.
      if (signal.aborted || !(error instanceof TavilyError && (error.status === 429 || error.status >= 500))) throw error;
      continue;
    }
    if (data.status !== "completed" && data.status !== "failed") continue;
    await settle((data.usage as { credits?: unknown } | undefined)?.credits);
    if (data.status === "failed") throw new Error("Tavily: istraživanje nije uspelo.");
    return { report: asText(data.content), pages: asList<Result>(data.sources).flatMap(({ url, title }) => toPage(url, title, "")) };
  }
}

export async function research(task: string, depth: "research" | "deep", log: AnswerLog, stop: AbortSignal): Promise<Research> {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(RESEARCH_WAIT[depth])]);
  // Slanje se ne prekida dugmetom: započeto istraživanje se naplaćuje, pa mora da se zna njegov broj.
  const body = { input: task, model: depth === "deep" ? "pro" : "mini" };
  const { data, settle, key } = await spend("/research", body, WEB_CREDITS[depth], log, AbortSignal.timeout(30_000));
  const work = followResearch(asText(data.request_id), key, settle);
  work.catch((error) => console.error("Istraživanje:", error));
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      const cancel = () => reject(signal.reason);
      if (signal.aborted) cancel();
      else signal.addEventListener("abort", cancel, { once: true });
    }),
  ]);
}
