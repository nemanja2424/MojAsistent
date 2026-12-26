/** Strana sa interneta na koju se odgovor poziva. */
export type Source = { url: string; title: string };

const MAX_SOURCES = 8;
/** Agent uz svaku stavku ima bar jednu stranu. */
export const AGENT_SOURCES = 60;

/** Adresa bez oznake koju OpenAI dodaje, ili null ako nije obična veb adresa. */
function cleanUrl(input: unknown): string | null {
  if (typeof input !== "string" || !URL.canParse(input)) return null;
  const url = new URL(input);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.searchParams.get("utm_source") === "openai") url.searchParams.delete("utm_source");
  return url.href;
}

export const siteName = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** Svaka strana jednom, redom kojim se pominju. */
export function toSources(citations: { url?: unknown; title?: unknown }[], max = MAX_SOURCES): Source[] {
  const sources = new Map<string, Source>();
  for (const { url: input, title } of citations) {
    const url = cleanUrl(input);
    if (!url || sources.has(url)) continue;
    sources.set(url, { url, title: (typeof title === "string" && title.trim().slice(0, 200)) || siteName(url) });
  }
  return [...sources.values()].slice(0, max);
}

/** Odgovor bez oznake u adresama, da se i iz teksta otvara čista adresa. */
export const cleanLinks = (answer: string) => answer.replace(/\?utm_source=openai&/g, "?").replace(/[?&]utm_source=openai\b/g, "");

/** Izvori ispod kopiranog odgovora. */
export const listSources = (sources: Source[]) =>
  sources.length > 0 ? `\n\nIzvori:\n${sources.map(({ url, title }) => `- [${title.replace(/[[\]]/g, "")}](${url})`).join("\n")}` : "";
