import { siteName, type Source } from "./sources.ts";

// Tekst oko pretrage za NVIDIA modele: šta model traži, šta dobija i kako se poziva na strane.

const TIMES = ["any", "now", "day", "week", "month", "year"] as const;
/** `isLocal` je pretraga o Srbiji i okolini. „now“ su podaci koji se stalno menjaju, kao kurs, a ostalo je starost vesti. */
export type Search = { query: string; isLocal: boolean; time: (typeof TIMES)[number] };

/** Strana koju je pretraga našla. */
export type Page = Source & { text: string; published: string | null };

const MAX_QUERY = 200;

/** Redovi „rs | now | kurs evra NBS“. Sve drugo, i „NONE“, znači da nema šta da se traži. */
export function parseSearches(reply: string, max: number): Search[] {
  const searches = new Map<string, Search>();
  for (const line of reply.split("\n")) {
    const match = /^[\s\-*\d.)`]*(rs|world)\s*\|\s*(\w+)\s*\|\s*(.+)$/i.exec(line);
    if (!match) continue;
    const query = match[3].replace(/[`|]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
    const time = TIMES.find((name) => name === match[2].toLowerCase()) ?? "any";
    if (query) searches.set(query.toLowerCase(), { query, isLocal: match[1].toLowerCase() === "rs", time });
  }
  return [...searches.values()].slice(0, max);
}

/** Tekst strane bez slika i adresa, koje samo troše tokene. */
const cleanPage = (text: string) =>
  text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<\/?search_results>/gi, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();

/** Model je rekao da ništa nije potrebno. */
export const isNone = (reply: string) => /^\W*none\W*$/i.test(reply);

/** Adrese iz odgovora, svaka jednom. */
export function parseLinks(reply: string, max: number): string[] {
  const links = (reply.match(/https?:\/\/[^\s|<>"'`\]]+/gi) ?? []).map((link) => link.replace(link.includes("(") ? /[.,;:!?]+$/ : /[.,;:!?)]+$/, ""));
  return [...new Set(links.filter((link) => URL.canParse(link)))].slice(0, max);
}

/** Naslov strane iz njenog teksta, a ako ga nema, iz kraja adrese. */
export function titleOf(url: string, text = ""): string {
  const heading = /^#{1,2}\s+(.+)$/m.exec(text)?.[1].replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").trim();
  if (heading) return heading;
  if (!URL.canParse(url)) return "";
  const end = new URL(url).pathname.split("/").filter(Boolean).at(-1) ?? "";
  try {
    return decodeURIComponent(end).replace(/\.\w{2,5}$/, "").replace(/[-_+]+/g, " ").trim();
  } catch {
    return "";
  }
}

const PAGE_LENGTH = 3500;
/** Toliko teksta stoji i pre nađenog mesta, zbog naslova i zaglavlja tabele. */
const BEFORE_MATCH = 600;

/** Najbolji delovi strane, a uz njih i širi tekst oko prvog, jer tačan broj često stoji odmah pored. */
export function readPage(snippets: string, whole: string, length = PAGE_LENGTH): string {
  const best = cleanPage(snippets);
  const page = cleanPage(whole);
  if (!page) return best;
  if (!best) return page.slice(0, length);
  const found = page.indexOf(best.slice(0, 50));
  const start = Math.max(0, found - BEFORE_MATCH);
  return `${best}\n---\n${page.slice(start, start + length)}`;
}

const MAX_RESULTS_LENGTH = 45_000;
const MAX_REPORT_LENGTH = 30_000;

/** Nađene strane za model, a kod istraživanja i izveštaj. Redni broj strane je i njena oznaka. */
export function describePages(pages: Page[], report = ""): string {
  const summary = report.replace(/<\/?search_results>/gi, "").trim().slice(0, MAX_REPORT_LENGTH);
  let length = summary.length;
  const blocks = summary ? [`Research report:\n${summary}`, "Sources:"] : [];
  for (const [index, { title, url, text, published }] of pages.entries()) {
    const block = `[S${index + 1}] ${title}\n${url}${published ? `\nPublished: ${published}` : ""}${text && `\n${text}`}`;
    length += block.length;
    if (length > MAX_RESULTS_LENGTH) break;
    blocks.push(block);
  }
  return `<search_results>\n${blocks.join("\n\n") || "Nothing was found."}\n</search_results>`;
}

const MARK = / ?\[(S\d+(?:\s*,\s*S\d+)*)\]/gi;
/** Oznaka koja možda još stiže. */
const OPEN_MARK = / ?(?:\[(?:S[\dS,\s]*)?)?$/i;

const linkTo = ({ url }: Source) => `[${siteName(url)}](${url.replace(/\(/g, "%28").replace(/\)/g, "%29")})`;

/**
 * Oznake [S1] pretvara u linkove, i kad stignu u delovima. Model adresu ne piše sam, da je ne pogreši.
 * `add` vraća tekst spreman za prikaz i strane na koje se poziva, a `end` ono što je ostalo.
 */
export function citePages(pages: Page[]) {
  let held = "";
  const convert = (text: string) => {
    const cited: Source[] = [];
    const linked = text.replace(MARK, (_, marks: string) => {
      const found = [...new Set(marks.match(/\d+/g)!)].flatMap((number) => pages[Number(number) - 1] ?? []);
      cited.push(...found.map(({ url, title }) => ({ url, title })));
      return found.length > 0 ? ` (${found.map(linkTo).join(", ")})` : "";
    });
    return { text: linked, cited };
  };
  return {
    add(text: string) {
      held += text;
      const end = held.search(OPEN_MARK);
      const ready = held.slice(0, end);
      held = held.slice(end);
      return convert(ready);
    },
    end() {
      const rest = held;
      held = "";
      return convert(rest);
    },
  };
}
