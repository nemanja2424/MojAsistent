import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import type { AnswerLog } from "./answer-info";
import { db } from "./db";
import { RajkaError } from "./rajka-error";
import { readPage, titleOf, type Page, type Search } from "./search-text";
import { toSources } from "./sources";
import { crawlCredits, mapCredits, WEB_CREDITS, WEB_LIMITS } from "./web-modes";

// Internet za NVIDIA modele. ChatGPT modeli pretražuju preko OpenAI-ja i ovde se ne broje.
// Besplatno je 1.000 kredita mesečno. Najveća moguća cena se zauzme pre slanja, a posle se upiše stvarna.

const API_URL = "https://api.tavily.com";
export const FREE_MONTHLY = 1000;
/** Malo ispod besplatnog, da brojanje nikad ne kasni za njihovim. */
export const STOP_MONTHLY = 950;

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

/** Zauzima kredite u jednom upitu, pa ni istovremena pitanja ne mogu da pređu granicu. Vraća funkciju koja upisuje stvarnu cenu. */
async function reserve(count: number, log: AnswerLog): Promise<(actual: unknown) => Promise<void>> {
  const { rows } = await db().query<{ month: string }>(
    `INSERT INTO search_usage AS u (month, credits) VALUES (date_trunc('month', now() AT TIME ZONE 'UTC')::date, $1::int)
     ON CONFLICT (month) DO UPDATE SET credits = u.credits + excluded.credits WHERE u.credits + excluded.credits <= $2::int
     RETURNING month::text`,
    [count, STOP_MONTHLY],
  );
  if (rows.length === 0) throw new CreditLimitError(`Nema ${count} slobodnih kredita za ovaj mesec.`);
  log.credits += count;
  return async (actual) => {
    if (typeof actual !== "number" || !Number.isFinite(actual) || actual === count) return;
    log.credits += Math.ceil(actual) - count;
    await db().query("UPDATE search_usage SET credits = greatest(credits + $1::int, 0) WHERE month = $2::date", [
      Math.ceil(actual) - count, rows[0].month,
    ]);
  };
}

export type SearchUsage = { month: number; monthLimit: number; monthStop: number };

/** Potrošnja u ovom mesecu, ili null ako pretraga nije podešena. */
export async function getSearchUsage(): Promise<SearchUsage | null> {
  if (!process.env.TAVILY_API_KEY) return null;
  const { rows } = await db().query<{ credits: number }>(
    "SELECT credits FROM search_usage WHERE month = date_trunc('month', now() AT TIME ZONE 'UTC')::date",
  );
  return { month: rows[0]?.credits ?? 0, monthLimit: FREE_MONTHLY, monthStop: STOP_MONTHLY };
}

async function request(path: string, body: object | null, signal: AbortSignal): Promise<Record<string, unknown>> {
  const response = await fetch(`${API_URL}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: body && JSON.stringify(body),
    signal,
  });
  if (response.ok) return response.json();
  const reason = (await response.text()).slice(0, 300);
  if (response.status === 401) throw new RajkaError("Tavily ne prihvata ključ. Proveri TAVILY_API_KEY.");
  if (response.status === 432 || response.status === 433) throw new CreditLimitError(reason);
  throw new TavilyError(response.status, reason);
}

/** Zauzme kredite i pošalje. Odbijen zahtev se ne naplaćuje, a prekinut ostaje ubrojan: bolje više nego manje. */
async function spend(path: string, body: object, credits: number, log: AnswerLog, signal: AbortSignal) {
  if (!process.env.TAVILY_API_KEY) {
    throw new RajkaError("Internet nije podešen. Nedostaje TAVILY_API_KEY u .env.local. Bez njega isključi internet u meniju globusa.");
  }
  const settle = await reserve(credits, log);
  try {
    return { data: await request(path, body, signal), settle };
  } catch (error) {
    const isRefused = error instanceof RajkaError || error instanceof CreditLimitError || (error instanceof TavilyError && error.status < 500);
    if (isRefused) await settle(0);
    throw error;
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

async function followResearch(id: string, settle: (actual: unknown) => Promise<void>): Promise<Research> {
  const signal = AbortSignal.timeout(RESEARCH_TIMEOUT);
  while (true) {
    await sleep(RESEARCH_POLL, undefined, { signal });
    let data;
    try {
      data = await request(`/research/${encodeURIComponent(id)}?include_usage=true`, null, signal);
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
  const { data, settle } = await spend("/research", body, WEB_CREDITS[depth], log, AbortSignal.timeout(30_000));
  const work = followResearch(asText(data.request_id), settle);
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
