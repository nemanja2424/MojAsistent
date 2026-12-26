import type { Day } from "./day.ts";
import { toLatin } from "./latin.ts";
import { siteName, type Source } from "./sources.ts";

// Stanje agenta. Vodi ga kod, a ne model: model samo predlaže sledeći korak i vadi podatke iz strana.

/** Red tabele. `values` ide redom kojim i kolone, a prazno znači da podatak nije nađen. */
export type AgentRow = {
  id: number;
  name: string;
  /** Zvanični sajt, ako je nađen. */
  site: string;
  values: string[];
  /** Mesta strana u `pages` sa kojih su podaci. */
  sources: number[];
  isDropped: boolean;
  /** Zašto je izbačen. */
  reason: string;
  /** Koliko puta je agent posebno tražio podatke za njega. */
  tries: number;
};
export type AgentNote = { text: string; source: number | null };
/** `isUseful` je strana iz pretrage koju vredi otvoriti celu. */
export type AgentPage = Source & { isRead: boolean; isUseful: boolean };
export type AgentStep = {
  kind: "plan" | "search" | "read" | "fill" | "choose" | "check" | "calculate" | "write";
  text: string;
  detail: string;
  state: "running" | "done" | "failed";
};
/** Obaveza koju agent predlaže. U plan ulazi tek kad je korisnik potvrdi. */
export type AgentTodo = { title: string; date: Day | null };

export type AgentState = {
  goal: string;
  kind: "list" | "report";
  /** Koliko stavki se traži; 0 za izveštaj. */
  target: number;
  /** Broj je samo cilj, a ne granica: dok ima dobrih stavki i kredita, nastavlja se i preko njega. */
  canExceed: boolean;
  columns: string[];
  plan: string[];
  doneWhen: string;
  wantsTodos: boolean;
  rows: AgentRow[];
  notes: AgentNote[];
  pages: AgentPage[];
  queries: string[];
  steps: AgentStep[];
  /** Potrošeno od početka, i posle svakog nastavka. */
  credits: number;
  /** Do koliko ukupno sme sada. */
  limit: number;
  isReviewed: boolean;
  todos: AgentTodo[];
  areTodosAdded: boolean;
  /** Zašto je stao. */
  problem: string;
};

/**
 * - „plan“ i „review“ čekaju korisnika
 * - „limited“ je napisao odgovor, ali je stao na granici kredita
 * - „stopped“ i „failed“ mogu da se nastave
 */
export type AgentStatus = "plan" | "running" | "review" | "limited" | "done" | "stopped" | "failed";

/** Ono što se vidi u chatu. */
export type AgentTask = {
  id: string;
  questionId: string;
  status: AgentStatus;
  state: Omit<AgentState, "notes" | "pages" | "queries">;
};

/** Šta je korisnik izabrao na kartici: „go“ nastavlja, „replan“ menja plan, a „write“ piše odgovor od nađenog. */
export type AgentAction = { type: "go" | "replan" | "write"; text: string; dropped: number[]; added: string[] };

/** Stavka koja se uklapa, ali u nju agent još nije ušao. Dolazi na red kad druga otpadne, ili kad ima kredita. */
export const SPARE = "preko traženog broja";

/** Najviše stavki uz najveću granicu kredita. Više od ovoga model ne bi držao pred sobom. */
export const MAX_ROWS = 150;
const FEW_ROWS = 40;
/** Toliko stavki po kreditu može da se obradi, kad se odbije skupljanje spiska. */
const ROWS_PER_CREDIT = 0.3;
/** Koliko kandidata staje u spisak: raste sa granicom kredita i traženim brojem. */
export const rowLimit = ({ limit, target }: Pick<AgentState, "limit" | "target">) =>
  Math.min(MAX_ROWS, Math.max(FEW_ROWS, Math.ceil(target * 1.5), Math.floor(limit * ROWS_PER_CREDIT)));
export const MAX_COLUMNS = 8;
const MAX_NOTES = 250;
const MAX_VALUE = 300;

export const newState = (plan: Pick<AgentState, "goal" | "kind" | "target" | "canExceed" | "columns" | "plan" | "doneWhen" | "wantsTodos">): AgentState => ({
  ...plan,
  rows: [], notes: [], pages: [], queries: [], steps: [], credits: 0, limit: 0, isReviewed: false, todos: [], areTodosAdded: false, problem: "",
});

export function toTask(id: string, questionId: string, status: AgentStatus, state: AgentState): AgentTask {
  const shown: Partial<AgentState> = { ...state };
  delete shown.notes;
  delete shown.pages;
  delete shown.queries;
  return { id, questionId, status, state: shown as AgentTask["state"] };
}

// --- tekst ---

export const cleanValue = (text: string) => toLatin(text).replace(/\s+/g, " ").trim().slice(0, MAX_VALUE);

/** Bez kvačica i znakova, za poređenje. */
const plain = (text: string) =>
  toLatin(text).toLowerCase().replace(/đ/g, "dj").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const LEGAL_FORM = /\b(?:d o o|doo|a d|ad|p r|pr|szr|str|sztr|sur|llc|ltd|inc|gmbh)\b/g;
export const nameKey = (name: string) => plain(name).replace(LEGAL_FORM, " ").replace(/\s+/g, " ").trim() || plain(name);

/** Početak reči, da „kontakt“ i „kontakti“ budu isto. */
const queryWords = (query: string) => new Set(plain(query).split(" ").map((word) => word.slice(0, 5)));
/** Skoro iste pretrage donose iste strane, a model ih rado ponavlja drugim redom ili sa jednom rečju više. */
export function isSameSearch(a: string, b: string): boolean {
  const [first, second] = [queryWords(a), queryWords(b)];
  const shared = [...first].filter((word) => second.has(word)).length;
  return shared / (first.size + second.size - shared) >= 0.7;
}

/** Na ovima stoje mnoge firme, pa adresa ne znači da je sajt njen. */
const SHARED_SITES =
  /(?:^|\.)(?:facebook|instagram|linkedin|tiktok|youtube|twitter|x|google|maps\.google|kupujemprodajem|halooglasi|companywall|wikipedia|yelp|tripadvisor|foursquare|planplus|011info|navidiku|linktr)\.\w+(?:\.\w+)?$/i;

/** Adresa sajta sa protokolom, ili prazno ako to nije sopstveni sajt. */
export function cleanSite(input: string): string {
  const text = input.trim();
  if (!text || /\s|@/.test(text)) return "";
  const address = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(address)) return "";
  const { hostname } = new URL(address);
  return hostname.includes(".") && !SHARED_SITES.test(hostname) ? address : "";
}

/**
 * Broj telefona, mejl ili adresa sajta moraju da pišu na strani, jer ih model ume da izmisli.
 * Ostalo se ne proverava, jer može biti prepričano.
 */
export function isSupported(value: string, text: string): boolean {
  const page = text.toLowerCase();
  const mails = value.toLowerCase().match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [];
  if (mails.some((mail) => !page.includes(mail))) return false;
  const digits = page.replace(/[\s()/.\-–]/g, "");
  const phones = value.match(/\+?\d[\d\s()/.\-–]{6,}\d/g) ?? [];
  return phones.every((phone) => {
    const number = phone.replace(/\D/g, "").replace(/^(?:00)?381/, "").replace(/^0+/, "");
    return number.length < 7 || digits.includes(number);
  });
}

// --- tabela ---

export const activeRows = ({ rows }: AgentState) => rows.filter(({ isDropped }) => !isDropped);
export const spareRows = ({ rows }: Pick<AgentState, "rows">) => rows.filter(({ isDropped, reason }) => isDropped && reason === SPARE);
export const gapsOf = ({ columns }: Pick<AgentState, "columns">, { values }: AgentRow) => columns.filter((_, index) => !values[index]);
/** Stavke za koje vredi još posebno tražiti. Sajt se otvara i kad ništa ne fali, jer je tačniji od tuđeg spiska. */
export const unfinishedRows = (state: AgentState) =>
  activeRows(state).filter((row) => (row.tries < 2 && gapsOf(state, row).length > 0) || (row.tries === 0 && row.site !== ""));

/** Ima šta da se traži, a agent još nije ulazio. */
export const isUntouched = (state: Pick<AgentState, "columns">, row: AgentRow) => row.tries === 0 && (row.site !== "" || gapsOf(state, row).length > 0);

/** Pušta na red onoliko novih stavki koliko može da se obradi, redom kojim stoje. Ostale čekaju kao rezerva. */
export function admitRows(state: AgentState, affordable: number) {
  const waiting = state.rows.filter((row) => isUntouched(state, row) && (!row.isDropped || row.reason === SPARE));
  const done = activeRows(state).length - waiting.filter(({ isDropped }) => !isDropped).length;
  const room = Math.max(affordable, state.target - done);
  waiting.forEach((row, index) => Object.assign(row, index < room ? { isDropped: false, reason: "" } : { isDropped: true, reason: SPARE }));
}

/** Isti je po imenu, ili po sajtu kad se i imena delom poklapaju: jedan sajt može da ima mnogo proizvoda. */
function findRow({ rows }: AgentState, name: string, site: string): AgentRow | undefined {
  const key = nameKey(name);
  const words = key.split(" ").filter((word) => word.length > 3);
  return (
    rows.find((row) => nameKey(row.name) === key) ??
    (site ? rows.find((row) => row.site && siteName(row.site) === siteName(site) && words.some((word) => nameKey(row.name).includes(word))) : undefined)
  );
}

export function addRow(state: AgentState, name: string, most = rowLimit(state)): AgentRow | null {
  if (state.rows.length >= most || findRow(state, name, "")) return null;
  const id = Math.max(0, ...state.rows.map((row) => row.id)) + 1;
  const row = { id, name, site: "", values: state.columns.map(() => ""), sources: [], isDropped: false, reason: "", tries: 0 };
  state.rows.push(row);
  return row;
}

/** Popunjava samo prazna polja, osim kad je izvor sajt same stavke: njemu se više veruje. Vraća broj novih podataka. */
export function fillRow(row: AgentRow, { site = "", values }: { site?: string; values: string[] }, page: number, url: string): number {
  const ownSite = cleanSite(site);
  if (!row.site && ownSite) row.site = ownSite;
  const isOwn = row.site !== "" && URL.canParse(url) && siteName(url) === siteName(row.site);
  let filled = 0;
  values.forEach((value, index) => {
    if (!value || (row.values[index] && !isOwn) || row.values[index] === value) return;
    if (!row.values[index]) filled += 1;
    row.values[index] = value;
  });
  if (!row.sources.includes(page) && (filled > 0 || row.sources.length === 0)) row.sources.push(page);
  return filled;
}

export type FoundRow = { name: string; site: string; values: string[] };

/** Upisuje nađene stavke. Nove dodaje samo dok ima mesta. */
export function mergeRows(state: AgentState, found: FoundRow[], page: number): { added: number; filled: number } {
  let added = 0;
  let filled = 0;
  for (const { name: input, site, values } of found) {
    const name = cleanValue(input);
    if (name.length < 2) continue;
    const known = findRow(state, name, cleanSite(site));
    const row = known ?? addRow(state, name);
    if (!row) continue;
    if (!known) added += 1;
    filled += fillRow(row, { site, values }, page, state.pages[page].url);
  }
  return { added, filled };
}

export function addNote(state: AgentState, input: string, source: number | null): boolean {
  const text = cleanValue(input);
  if (!text || state.notes.length >= MAX_NOTES || state.notes.some((note) => plain(note.text) === plain(text))) return false;
  state.notes.push({ text, source });
  return true;
}

/** Mesto strane u spisku. Ista adresa stoji jednom. */
export function addPage(state: AgentState, { url, title }: Source): number {
  const found = state.pages.findIndex((page) => page.url === url);
  return found >= 0 ? found : state.pages.push({ url, title: title || siteName(url), isRead: false, isUseful: false }) - 1;
}

const cell = (text: string) => text.replace(/\|/g, "/").replace(/[[\]]/g, "").replace(/\s+/g, " ").trim();
const link = (text: string, url: string) => `[${cell(text)}](${url.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/\|/g, "%7C")})`;
const TABLE_SOURCES = 3;

/** Tabela za odgovor. Piše je kod, da se nijedan red ni podatak ne izgubi u prepričavanju. */
export function toTable(state: AgentState): string {
  const rows = activeRows(state);
  if (rows.length === 0) return "";
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [
    line(["#", "Naziv", ...state.columns.map(cell), "Izvor"]),
    line(["---", "---", ...state.columns.map(() => "---"), "---"]),
    ...rows.map((row, index) =>
      line([
        String(index + 1),
        row.site ? link(row.name, row.site) : cell(row.name),
        ...state.columns.map((_, column) => cell(row.values[column]) || "nije nađeno"),
        row.sources.slice(0, TABLE_SOURCES).map((page) => link(siteName(state.pages[page].url), state.pages[page].url)).join(", ") || "–",
      ]),
    ),
  ].join("\n");
}

/** Ispod tabele: šta nije ušlo u nju i zašto. */
export function toLeftOut(state: AgentState): string {
  const spares = state.canExceed ? spareRows(state) : [];
  const dropped = state.rows.filter(({ isDropped, reason }) => isDropped && reason && reason !== SPARE);
  return [
    spares.length > 0 && `**Još kandidata, u njih nisam ulazila (${spares.length}):** ${spares.map(({ name }) => cell(name)).join(", ")}.`,
    dropped.length > 0 && `**Izbacila sam (${dropped.length}):** ${dropped.map(({ name, reason }) => `${cell(name)} (${cell(reason).replace(/[.;]+$/, "")})`).join("; ")}.`,
  ].filter(Boolean).join("\n\n");
}

/** Strane na koje se tabela poziva. */
export const tableSources = (state: AgentState): Source[] =>
  [...new Set(activeRows(state).flatMap(({ sources }) => sources.slice(0, TABLE_SOURCES)))].map((page) => ({ url: state.pages[page].url, title: state.pages[page].title }));
