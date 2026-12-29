import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import * as z from "zod";
import {
  activeRows, addNote, addPage, addRow, admitRows, cleanValue, fillRow, gapsOf, isSameSearch, isSupported, isUntouched, MAX_COLUMNS, MAX_ROWS, mergeRows, newState, rowLimit, SPARE,
  spareRows, tableSources, toLeftOut, toTable, toTask, unfinishedRows, type AgentAction, type AgentRow, type AgentState, type AgentStatus, type AgentStep, type AgentTask,
} from "./agent-state";
import {
  CHECK_RULES, CHECK_SHAPE, CHOICE_SHAPE, choiceRules, columnKeys, describePrevious, describeState, LIST_NOTE, MAX_TODOS, PLAN_NOTE, PLAN_SHAPE,
  planRules, QUERIES_SHAPE, queriesRules, READ_AGAIN_NOTE, READ_NOTE, readRules, readShape, replanNote, REPORT_NOTE, ROW_NOTE, rowRules, rowShape, stepRules, stepShape, TODOS_NOTE, TODOS_SHAPE,
  todosRules, type Plan, type Step, type Tool,
} from "./agent-prompts";
import { deleteTask, keepBusy, readPreviousTask, readTask, saveTask } from "./agent-tasks";
import type { AnswerLog } from "./answer-info";
import { calculate } from "./calculate";
import { estimateTokens } from "./chat-memory";
import { MAIN_MODEL } from "./chat-models";
import type { Day } from "./day";
import { formatCount } from "./format";
import { describePersonal } from "./rajka-settings";
import { askData, streamAnswer, type AnswerPart, type AnswerSettings, type Turn } from "./rajka";
import { BusyError, RajkaError } from "./rajka-error";
import { openPage } from "./read-site";
import type { Page, Search } from "./search-text";
import { toLatin } from "./latin";
import { siteName } from "./sources";
import { CreditLimitError, readLinks, searchWeb } from "./tavily";
import { isDay } from "./validation";

// Agent: Nemotron bira sledeći korak, a ovaj kod ga izvršava, pamti nađeno i čuva granicu kredita.
// Radi samo za NVIDIA modele. Tekst rezultata piše model izabran u chatu.

/** Kad je true, korisnik pregleda spisak pre ulaska u stavke. Kad je false, ulazi se u sve što se uklapa. */
const CONFIRM_LIST = false;

/** Zašto uz rezultat istraživanja nema izmena u planu. */
const FROM_RESULTS = "this answer only presents the research; tasks from it are offered separately, below the answer, when the user asked for them";

const AGENT_TIMEOUT = 120 * 60_000;
/** Najviše odluka u jednom nastavku: više kredita traži i više koraka. */
const maxSteps = (credits: number) => 25 + Math.floor(credits / 20);
/** Posle ovoliko koraka bez ičeg novog nema svrhe nastavljati. */
const MAX_IDLE = 3;
/** Najveći deo granice za skupljanje spiska, da ostane za podatke o svakoj stavki. */
const COLLECT_SHARE = 0.4;
/** Kandidata se skuplja više nego što se traži, jer deo uvek otpadne. */
const COLLECT_EXTRA = 1.5;
/** Kredita po stavki, kad se računa u koliko njih može da se uđe. Često je dovoljno i manje, pa se ostatak troši na sledeće. */
const ROW_COST = 2;
/** Strana iz pretrage je ovde odsečena, pa cela verovatno ima još. */
const CUT_TEXT = 3400;
const PLAN_TURNS = 9;
/** NVIDIA prima oko 40 zahteva u minuti. */
const REQUEST_GAP = 1600;
const ROWS_AT_ONCE = 4;
/** Stavki u jednom krugu, da upiti za sve njih stanu u jedan odgovor modela. */
const ROWS_PER_FILL = 40;
const CHUNK = 14_000;
const MAX_CHUNKS = 3;
/** Kraći tekst znači da sajt sadržaj crta tek u pregledaču. */
const LEAST_TEXT = 300;

let nextRequest = 0;
/** Pitanja idu u razmaku, da servis ne odbije ceo posao. */
async function waitForTurn(signal: AbortSignal) {
  const start = Math.max(Date.now(), nextRequest);
  nextRequest = start + REQUEST_GAP;
  if (start > Date.now()) await sleep(start - Date.now(), undefined, { signal });
}

type Input = {
  chatId: string;
  /** null kad radi kao posao u pozadini: tada nema karticu, pitanja ni nastavak, a korake pamti posao. */
  questionId: string | null;
  turns: Turn[];
  summary: string;
  today: Day;
  log: AnswerLog;
  settings: AnswerSettings;
  /** Da li plan prvo potvrđuje korisnik (Podešavanja > Rajka), ili posao kreće odmah. */
  showPlan: boolean;
  /** Prazno za novo pitanje. */
  action: AgentAction | null;
};
type Material = { index: number; url: string; title: string; text: string; signs: string[] };

const withoutEmpty = (texts: string[]) => texts.map(cleanValue).filter(Boolean);
const count = (value: number, one: string, few: string, many: string) => {
  const isFew = value % 10 >= 2 && value % 10 <= 4 && !(value % 100 >= 12 && value % 100 <= 14);
  return `${formatCount(value)} ${value % 10 === 1 && value % 100 !== 11 ? one : isFew ? few : many}`;
};

class Agent {
  id = "";
  status: AgentStatus = "running";
  /** Nema više kredita za ovaj mesec. */
  isMonthSpent = false;
  private inFlight = 0;
  private saving: Promise<unknown> = Promise.resolve();
  private readonly spentBefore: number;

  constructor(
    readonly input: Input,
    readonly state: AgentState,
    readonly signal: AbortSignal,
    private readonly onTask: (task: AgentTask) => void,
  ) {
    this.spentBefore = state.credits;
  }

  // --- krediti ---

  get spent() {
    return this.spentBefore + this.input.log.credits;
  }

  get left() {
    return this.isMonthSpent ? 0 : Math.max(0, this.state.limit - this.spent - this.inFlight);
  }

  /** Granica se proverava pre slanja, pa ni istovremeni koraci ne mogu da je pređu. Vraća null kad nema dovoljno. */
  private async spend<T>(credits: number, work: () => Promise<T>): Promise<T | null> {
    if (this.left < credits) return null;
    this.inFlight += credits;
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof CreditLimitError)) throw error;
      this.isMonthSpent = true;
      return null;
    } finally {
      this.inFlight -= credits;
    }
  }

  // --- stanje ---

  async save(status = this.status) {
    this.status = status;
    this.state.credits = this.spent;
    const { chatId, questionId } = this.input;
    if (questionId) {
      const json = JSON.stringify(this.state);
      const saved = this.saving.catch(() => {}).then(() => saveTask(chatId, questionId, status, json));
      this.saving = saved;
      this.id = await saved;
    }
    this.onTask(toTask(this.id, questionId ?? "", status, this.state));
  }

  private async begin(kind: AgentStep["kind"], text: string): Promise<AgentStep> {
    const step: AgentStep = { kind, text: text.slice(0, 300), detail: "", state: "running" };
    this.state.steps.push(step);
    await this.save();
    return step;
  }

  private async end(step: AgentStep, detail: string, isDone = true) {
    Object.assign(step, { detail, state: isDone ? "done" : "failed" });
    await this.save();
  }

  // --- pitanja modelu ---

  /** Odgovor zadatog oblika. Kad je servis pretrpan ili odgovor neispravan, proba ponovo, ali bez razmišljanja, jer se ono ume zaglaviti. */
  async ask<T extends z.ZodType>(shape: T, rules: string, material: string, { think = false, turns }: { think?: boolean; turns?: Turn[] } = {}): Promise<z.infer<T>> {
    const schema = z.toJSONSchema(shape);
    for (let attempt = 1; ; attempt++) {
      await waitForTurn(this.signal);
      const isThinking = think && attempt === 1;
      try {
        const signal = AbortSignal.any([this.signal, AbortSignal.timeout(isThinking ? 75_000 : 45_000)]);
        const options = { schema, think: isThinking, maxTokens: isThinking ? 8000 : 5000, signal, log: this.input.log };
        return shape.parse(await askData(rules, material, options, turns));
      } catch (error) {
        this.signal.throwIfAborted();
        if (attempt === 3 || (error instanceof RajkaError && !(error instanceof BusyError))) throw error;
        console.error("Agent, pokušavam ponovo:", error instanceof Error ? error.message.slice(0, 300) : error);
        await sleep(attempt * 3000, undefined, { signal: this.signal });
      }
    }
  }

  // --- pretraga i čitanje ---

  private values(row: Record<string, unknown>, text: string): string[] {
    return columnKeys(this.state.columns).map((key) => {
      const value = cleanValue(String(row[key] ?? ""));
      return isSupported(value, text) ? value : "";
    });
  }

  private describe = (pages: Pick<Material, "url" | "title" | "text" | "signs">[]) =>
    pages
      .map(({ url, title, text, signs }, index) => `[${index + 1}] ${title}\n${url}${signs.length > 0 ? `\nSigns: ${signs.join("; ")}` : ""}\n${text}`)
      .join("\n\n");

  /** Vadi stavke i beleške. `links` su linkovi sa strane, koji mogu da se otvore sledeći. */
  private async take(pages: Material[], links: { url: string; text: string }[] = []) {
    if (pages.length === 0) return { added: 0, filled: 0, notes: 0 };
    const linkList = links.map(({ url, text }, index) => `[${pages.length + index + 1}] ${text}: ${url}`).join("\n");
    const material = `<pages>\n${this.describe(pages)}${linkList && `\n\nLinks on the page:\n${linkList}`}\n</pages>`;
    const read = async (note: string) => {
      const found = await this.ask(readShape(this.state), readRules(this.state), `${material}\n\n${note}`);
      return { ...found, rows: (found as { rows?: { name: string; from: number; site: string }[] }).rows ?? [] };
    };
    let found = await read(READ_NOTE);
    if (found.rows.length + found.notes.length === 0) found = await read(READ_AGAIN_NOTE);
    const total = { added: 0, filled: 0, notes: 0 };
    const { rows } = found;
    for (const row of rows) {
      const page = pages[row.from - 1] ?? pages[0];
      const merged = mergeRows(this.state, [{ name: row.name, site: row.site, values: this.values(row, page.text) }], page.index);
      total.added += merged.added;
      total.filled += merged.filled;
    }
    for (const { text, from } of found.notes) {
      const page = pages[from - 1] ?? pages[0];
      if (!addNote(this.state, text, page.index)) continue;
      total.notes += 1;
      if (page.text.length >= CUT_TEXT) this.state.pages[page.index].isUseful = true;
    }
    for (const number of found.open.slice(0, 3)) {
      const index = pages[number - 1]?.index ?? (links[number - pages.length - 1] ? addPage(this.state, { url: links[number - pages.length - 1].url, title: links[number - pages.length - 1].text }) : -1);
      if (index >= 0) this.state.pages[index].isUseful = true;
    }
    return total;
  }

  private async find(search: Search): Promise<Material[] | null> {
    const pages = await this.spend(1, () => searchWeb(search, "search", this.input.log, this.signal));
    return pages && pages.map(({ url, title, text }) => ({ index: addPage(this.state, { url, title }), url, title, text, signs: [] }));
  }

  private summary({ added, filled, notes }: { added: number; filled: number; notes: number }): string {
    return (
      [
        added > 0 && count(added, "nova stavka", "nove stavke", "novih stavki"),
        filled > 0 && count(filled, "podatak", "podatka", "podataka"),
        notes > 0 && count(notes, "beleška", "beleške", "beleški"),
      ].filter(Boolean).join(", ") || "ništa novo"
    );
  }

  /** Sabira uspešne delove. Neuspeh jednog ne zaustavlja ostale, ali neispravan ključ zaustavlja sve. */
  private async gather(work: Promise<{ added: number; filled: number; notes: number }>[]) {
    const total = { added: 0, filled: 0, notes: 0 };
    let failed = 0;
    for (const outcome of await Promise.allSettled(work)) {
      if (outcome.status === "fulfilled") {
        total.added += outcome.value.added;
        total.filled += outcome.value.filled;
        total.notes += outcome.value.notes;
        continue;
      }
      this.signal.throwIfAborted();
      if (outcome.reason instanceof RajkaError && !(outcome.reason instanceof BusyError)) throw outcome.reason;
      console.error("Agent:", outcome.reason);
      failed += 1;
    }
    return { total, isWorking: failed < work.length, isUseful: total.added + total.filled + total.notes > 0 };
  }

  async search(step: Step): Promise<boolean> {
    const done = [...this.state.queries];
    const searches: Search[] = [];
    // Dok se spisak širi, mora da ostane kredita i za ulazak u nove stavke.
    const most = this.isExpanding ? Math.max(1, Math.floor(this.left / (2 * ROW_COST))) : this.left;
    for (const { q, region, time } of step.queries) {
      const query = cleanValue(q).slice(0, 200);
      if (!query || done.some((earlier) => isSameSearch(earlier, query)) || searches.length >= Math.min(5, most)) continue;
      done.push(query);
      searches.push({ query, isLocal: region === "rs", time });
    }
    if (searches.length === 0) return false;
    const names = searches.map(({ query }) => query);
    this.state.queries.push(...names);
    this.input.log.lookups.push(...names);
    const shown = await this.begin("search", `Tražim: ${names.join(" · ")}`);
    const { total, isWorking, isUseful } = await this.gather(searches.map(async (search) => this.take((await this.find(search)) ?? [])));
    await this.end(shown, isWorking ? this.summary(total) : "pretraga nije uspela", isWorking);
    return isUseful;
  }

  /** Strane sajta. Prvo ih čita aplikacija, besplatno, a Tavily samo ono što ona ne može. */
  private async openAll(urls: string[]): Promise<{ material: Material; links: { url: string; text: string }[] }[]> {
    const opened = await Promise.all(urls.map((url) => openPage(url, this.signal)));
    const failed = urls.filter((_, index) => (opened[index]?.text.length ?? 0) < LEAST_TEXT);
    let extracted: Page[] = [];
    if (failed.length > 0) {
      try {
        extracted = (await this.spend(Math.ceil(failed.length / 5), () => readLinks(failed, this.input.log, this.signal))) ?? [];
      } catch (error) {
        this.signal.throwIfAborted();
        if (error instanceof RajkaError) throw error;
        console.error("Agent, čitanje strane:", error);
      }
    }
    return urls.flatMap((url, position) => {
      const own = opened[position];
      const page = failed.includes(url) ? extracted.find((found) => found.url === url || siteName(found.url) === siteName(url)) : null;
      const text = page?.text ?? own?.text ?? "";
      if (text.length < 80) return [];
      const title = own?.title || page?.title || siteName(url);
      return { material: { index: addPage(this.state, { url, title }), url, title, text, signs: own?.signs ?? [] }, links: own?.links ?? [] };
    });
  }

  async read(step: Step): Promise<boolean> {
    const waiting = new Set(this.state.pages.filter(({ isRead }) => isRead).map(({ url }) => url));
    const urls = [...new Set(step.urls.map((url) => url.trim()))].filter((url) => /^https?:\/\//i.test(url) && URL.canParse(url) && !waiting.has(url)).slice(0, 5);
    if (urls.length === 0) return false;
    this.input.log.lookups.push(...urls);
    const shown = await this.begin("read", `Čitam: ${urls.map(siteName).join(" · ")}`);
    for (const url of urls) this.state.pages[addPage(this.state, { url, title: "" })].isRead = true;
    const pages = await this.openAll(urls);
    const { total, isWorking, isUseful } = await this.gather(
      pages.flatMap(({ material, links }) => {
        const chunks = Array.from({ length: Math.min(MAX_CHUNKS, Math.ceil(material.text.length / CHUNK)) }, (_, index) => material.text.slice(index * CHUNK, (index + 1) * CHUNK));
        return chunks.map((text, index) => this.take([{ ...material, text }], index === 0 ? links.filter((link) => link.text).slice(0, 40) : []));
      }),
    );
    const isRead = pages.length > 0 && isWorking;
    await this.end(shown, isRead ? this.summary(total) : "strana nije mogla da se pročita", isRead);
    return isUseful;
  }

  // --- podaci o svakoj stavki ---

  /** Upisuje podatke o jednoj stavki. Svaki se vezuje za stranu na kojoj stvarno piše. */
  private async takeRow(row: AgentRow, pages: Material[]): Promise<number> {
    if (pages.length === 0) return 0;
    const known = this.state.columns.flatMap((column, index) => (row.values[index] ? `${column}: ${row.values[index]}` : []));
    const material = `The thing: ${row.name}${row.site && `, website ${row.site}`}\nAlready known: ${known.join("; ") || "nothing"}\n\n<pages>\n${this.describe(pages)}\n</pages>\n\n${ROW_NOTE}`;
    const found = await this.ask(rowShape(this.state), rowRules(this.state), material);
    const values = this.values(found, pages.map(({ text }) => text).join("\n"));
    const sourceOf = values.map((value) => Math.max(0, pages.findIndex(({ text }) => value && text.toLowerCase().includes(value.toLowerCase()))));
    let filled = 0;
    pages.forEach((page, position) => {
      const own = values.map((value, index) => (sourceOf[index] === position ? value : ""));
      if (position === 0 || own.some(Boolean)) filled += fillRow(row, { site: position === 0 ? found.site : "", values: own }, page.index, page.url);
    });
    if (!found.fits && found.reason) Object.assign(row, { isDropped: true, reason: cleanValue(found.reason).slice(0, 120) });
    return filled;
  }

  /** Početna strana i do tri strane koje najviše obećavaju: kontakt, o nama i one koje pominju ono što fali. */
  private async readSite(row: AgentRow): Promise<number> {
    const [home] = await this.openAll([row.site]);
    if (!home) return 0;
    const wanted = columnKeys(gapsOf(this.state, row)).flatMap((key) => key.split("_")).filter((word) => word.length > 3);
    const score = ({ url, text }: { url: string; text: string }) => {
      const place = `${url} ${text}`.toLowerCase();
      if (/\.(?:pdf|jpe?g|png|zip|docx?)$/i.test(url)) return 0;
      return (/kontakt|contact/.test(place) ? 5 : 0) + (/o-nama|o nama|about|impres/.test(place) ? 3 : 0) + wanted.filter((word) => place.includes(word)).length * 2;
    };
    const best = home.links.map((link) => ({ ...link, score: score(link) })).filter((link) => link.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
    const others = (await Promise.all(best.map(({ url }) => openPage(url, this.signal)))).flatMap((page, index) =>
      page && page.text.length > 80
        ? { index: addPage(this.state, { url: best[index].url, title: page.title || best[index].text }), url: best[index].url, title: page.title, text: page.text, signs: page.signs }
        : [],
    );
    const pages = [home.material, ...others];
    for (const { index } of pages) this.state.pages[index].isRead = true;
    this.input.log.lookups.push(row.site);
    return this.takeRow(row, pages.map((page, index) => ({ ...page, text: page.text.slice(0, index === 0 ? 7000 : 5000) })));
  }

  private async completeRow(row: AgentRow, search: Search): Promise<number> {
    row.tries += 1;
    const hadSite = row.site !== "";
    let filled = hadSite ? await this.readSite(row) : 0;
    if (row.isDropped || gapsOf(this.state, row).length === 0) return filled;
    const found = await this.find(search);
    if (found === null) return filled;
    this.state.queries.push(search.query);
    this.input.log.lookups.push(search.query);
    filled += await this.takeRow(row, found);
    if (!hadSite && row.site && !row.isDropped && gapsOf(this.state, row).length > 0) filled += await this.readSite(row);
    return filled;
  }

  async fillRows(): Promise<boolean> {
    // Prvo u one u koje još nije ušao, a tek onda drugi pokušaj za ono što je ostalo prazno.
    const fresh = activeRows(this.state).filter((row) => isUntouched(this.state, row));
    const rows = (fresh.length > 0 ? fresh : unfinishedRows(this.state)).slice(0, ROWS_PER_FILL);
    if (rows.length === 0) return false;
    const shown = await this.begin("fill", `Ulazim u svaku stavku i tražim šta fali`);
    const searches = new Map<number, Search>();
    if (this.left > 0) {
      const material = rows.map((row) => `${row.id}. ${row.name} | known: ${row.values.filter(Boolean).join("; ") || "nothing"} | missing: ${gapsOf(this.state, row).join(", ")}`).join("\n");
      const planned = await this.ask(QUERIES_SHAPE, queriesRules(this.state), material);
      for (const { id, q, region } of planned.queries) if (q.trim()) searches.set(id, { query: cleanValue(q).slice(0, 200), isLocal: region === "rs", time: "any" });
    }
    let finished = 0;
    let next = 0;
    const totals: Promise<{ added: number; filled: number; notes: number }>[] = [];
    const work = async () => {
      let filled = 0;
      while (next < rows.length) {
        const row = rows[next++];
        try {
          filled += await this.completeRow(row, searches.get(row.id) ?? { query: `${row.name} ${gapsOf(this.state, row).slice(0, 2).join(" ")}`, isLocal: false, time: "any" });
        } catch (error) {
          this.signal.throwIfAborted();
          if (error instanceof RajkaError && !(error instanceof BusyError)) throw error;
          console.error(`Agent, ${row.name}:`, error);
        }
        shown.detail = `${++finished} od ${rows.length}`;
        await this.save();
      }
      return { added: 0, filled, notes: 0 };
    };
    for (let index = 0; index < ROWS_AT_ONCE; index++) totals.push(work());
    const { total, isUseful } = await this.gather(totals);
    await this.end(shown, `${count(finished, "stavka", "stavke", "stavki")}, ${this.summary(total)}`);
    return isUseful;
  }

  // --- odabir, račun i provera ---

  /** Izbacuje ono što se ne uklapa i ređa ostale od najbolje. Višak ide u rezervu samo kad je broj granica. Korisnik posle toga može sve da vrati. */
  async chooseRows() {
    const shown = await this.begin("choose", "Biram šta ostaje na spisku");
    const rows = activeRows(this.state);
    const material = rows.map((row) => `${row.id}. ${row.name}${row.site && ` (${row.site})`} | ${row.values.filter(Boolean).join("; ") || "no details yet"}`).join("\n");
    try {
      const { best, drop } = await this.ask(CHOICE_SHAPE, choiceRules(this.state), `${material}\n\nWhich of these rows do not belong?`);
      const chosen = drop.flatMap(({ id, kind, reason }) => {
        const row = rows.find((candidate) => candidate.id === id);
        return row && kind !== "missing_details" && kind !== "unsure" ? [{ row, reason }] : [];
      });
      // U probi je umeo da izbaci ceo spisak. Takvom odabiru se ne veruje, a svaka stavka se ionako proverava kasnije.
      const isTrusted = rows.length - new Set(chosen.map(({ row }) => row)).size >= Math.min(this.state.target, rows.length) / 2;
      if (isTrusted) for (const { row, reason } of chosen) Object.assign(row, { isDropped: true, reason: cleanValue(reason).slice(0, 120) || "ne uklapa se" });
      const place = (row: AgentRow) => (best.includes(row.id) ? best.indexOf(row.id) : best.length) + (row.isDropped ? MAX_ROWS * 2 : 0);
      this.state.rows.sort((a, b) => place(a) - place(b) || gapsOf(this.state, a).length - gapsOf(this.state, b).length);
    } catch (error) {
      // Bez odabira spisak i dalje može da pregleda korisnik.
      this.signal.throwIfAborted();
      console.error("Agent, odabir:", error);
    }
    if (!this.state.canExceed) for (const row of activeRows(this.state).slice(this.state.target)) Object.assign(row, { isDropped: true, reason: SPARE });
    await this.end(shown, `ostaje ${activeRows(this.state).length} od ${rows.length}`);
  }

  async calculate({ expression }: Step): Promise<boolean> {
    const result = calculate(expression);
    const shown = await this.begin("calculate", `Računam: ${expression}`);
    await this.end(shown, result === null ? "izraz nije ispravan" : `= ${result}`, result !== null);
    return result !== null && addNote(this.state, `${expression} = ${result}`, null);
  }

  /** Šta još vredi potražiti, ili prazno ako je dovoljno. */
  async check(): Promise<string> {
    const shown = await this.begin("check", "Proveravam da li nešto fali");
    try {
      const { is_enough, missing } = await this.ask(CHECK_SHAPE, CHECK_RULES, describeState(this.state, this.left), { think: true });
      await this.end(shown, is_enough || !missing ? "dovoljno je" : cleanValue(missing));
      return is_enough ? "" : missing;
    } catch (error) {
      this.signal.throwIfAborted();
      console.error("Agent, provera:", error);
      await this.end(shown, "provera nije uspela", false);
      return "";
    }
  }

  /** Umesto stavki koje su otpale ulaze rezervne, a kad broj nije granica, i sve ostale dok ima kredita. */
  private addSpares() {
    if (this.state.canExceed) return admitRows(this.state, Math.floor(this.left / ROW_COST));
    const missing = this.state.target - activeRows(this.state).length;
    for (const row of spareRows(this.state).slice(0, Math.max(0, missing))) Object.assign(row, { isDropped: false, reason: "" });
  }

  /** Spisak je pregledan i obrađen, a sme da raste. */
  private get isExpanding() {
    return this.state.kind === "list" && this.state.isReviewed && this.state.canExceed;
  }

  /** Koliko kandidata vredi skupiti pre odabira. */
  private get wantedRows() {
    const { target, canExceed, limit } = this.state;
    const affordable = canExceed ? ((limit - this.spentBefore) * (1 - COLLECT_SHARE)) / ROW_COST : 0;
    return Math.min(rowLimit(this.state), Math.max(target, affordable) * COLLECT_EXTRA);
  }

  private get isFull() {
    const { state } = this;
    if (state.kind !== "list") return false;
    if (!state.isReviewed) return activeRows(state).length >= this.wantedRows;
    if (!state.canExceed || activeRows(state).length < state.target) return activeRows(state).length >= state.target;
    // Pretraga ima smisla samo ako posle nje može da se uđe bar u jednu novu stavku.
    return state.rows.length >= rowLimit(state) || spareRows(state).length > 0 || this.left < 1 + ROW_COST;
  }

  private get tools(): Tool[] {
    // Kad je spisak pun, podatke o stavkama nalazi fill_rows, pa opšta pretraga samo troši kredite.
    const isCollecting = this.state.kind === "list" && !this.state.isReviewed;
    const isListPaid = isCollecting && this.state.rows.length > 0 && this.spent - this.spentBefore >= (this.state.limit - this.spentBefore) * COLLECT_SHARE;
    return [
      ...(this.left >= 1 && !isListPaid && !this.isFull ? (["search"] as const) : []),
      ...(this.waitingPages.length > 0 ? (["read"] as const) : []),
      ...(unfinishedRows(this.state).length > 0 ? (["fill_rows"] as const) : []),
    ];
  }

  /** Strane koje je čitanje izdvojilo, a još nisu otvorene cele. */
  private get waitingPages() {
    return this.state.pages.filter(({ isUseful, isRead }) => isUseful && !isRead);
  }

  /** Dosta je kandidata, ili skupljanje više ne donosi nove. */
  private hasEnoughRows(idle: number) {
    const rows = activeRows(this.state).length;
    return rows > 0 && (rows >= this.wantedRows || idle > 0 || !this.tools.includes("search"));
  }

  /**
   * Radi dok cilj nije ispunjen, dok ima kredita i dok koraci donose nešto novo. Vraća true ako čeka da korisnik pregleda spisak.
   * Model bira šta se traži i čita, ali ulazak u svaku stavku ne zavisi od njega: u probi je umeo da ga preskoči.
   */
  async work(): Promise<boolean> {
    const { state } = this;
    let hint = "";
    let isChecked = false;
    let isCollected = false;
    let idle = 0;
    const mostSteps = maxSteps(state.limit - this.spentBefore);
    for (let turn = 0; turn < mostSteps; turn++) {
      if (state.kind === "list") {
        if (state.isReviewed) this.addSpares();
        if (!state.isReviewed && (isCollected || this.hasEnoughRows(idle))) {
          await this.chooseRows();
          if (CONFIRM_LIST) return true;
          state.isReviewed = true;
          continue;
        }
        if (state.isReviewed && activeRows(state).some((row) => isUntouched(state, row))) {
          await this.fillRows();
          continue;
        }
      }
      const { tools } = this;
      if (tools.length === 0 || idle >= MAX_IDLE) break;
      // Dok spisak sme da raste i pretrage donose nove stavke, model ne odlučuje da je dosta.
      const mustGoOn = this.isExpanding && tools.includes("search") && idle === 0;
      const offered: Tool[] = [...tools, "calculate", ...(mustGoOn ? [] : (["finish"] as const))];
      const step = await this.ask(stepShape(offered), stepRules(this.input.today, offered), describeState(state, this.left, hint), { think: true });
      if (step.tool === "finish" && state.kind === "list" && !state.isReviewed && activeRows(state).length > 0) {
        // Model je zadovoljan spiskom, ali u stavke tek treba da se uđe.
        isCollected = true;
        continue;
      }
      if (step.tool === "finish") {
        // Čitanje je uglavnom besplatno, pa se izdvojene strane otvore i kad je model već zadovoljan.
        if (this.waitingPages.length > 0 && !isChecked) await this.read({ ...step, urls: this.waitingPages.map(({ url }) => url) });
        if (isChecked) break;
        isChecked = true;
        hint = await this.check();
        if (!hint) break;
        continue;
      }
      const known = state.rows.length;
      const isUseful =
        step.tool === "search" ? (await this.search(step)) && (!this.isExpanding || state.rows.length > known)
        : step.tool === "read" ? await this.read(step)
        : step.tool === "calculate" ? await this.calculate(step)
        : await this.fillRows();
      idle = isUseful ? 0 : idle + 1;
    }
    return false;
  }

  // --- rezultat ---

  async *write(): AsyncGenerator<AnswerPart> {
    const { state, input } = this;
    const { turns, summary, chatId, today, log, settings } = input;
    // Posao zaustavljen pre odabira ima i kandidate preko granice koju je korisnik zadao.
    if (state.kind === "list" && !state.canExceed && !state.isReviewed) {
      for (const row of activeRows(state).slice(state.target)) Object.assign(row, { isDropped: true, reason: SPARE });
    }
    const shown = await this.begin("write", "Pišem rezultat");
    const table = state.kind === "list" ? toTable(state) : "";
    const notes = state.notes.map(({ text, source }) => `- ${text}${source === null ? "" : ` [S${source + 1}]`}`).join("\n");
    const dropped = state.rows.filter((row) => row.isDropped && row.reason && row.reason !== SPARE).map(({ name, reason }) => `${name}: ${reason}`);
    const material = [
      `Goal: ${state.goal}`, table && `Table:\n${table}`, `Notes:\n${notes || "none"}`, !table && dropped.length > 0 && `Left out: ${dropped.join("; ")}`,
      this.left < 1 && "The work stopped at the credit limit that the user set.",
    ].filter(Boolean).join("\n\n");
    const findings = {
      pages: state.pages.map(({ url, title }) => ({ url, title, text: "", published: null })),
      note: `<search_results>\n${material}\n</search_results>\n\n${table ? LIST_NOTE : REPORT_NOTE}${state.wantsTodos ? `\n${TODOS_NOTE}` : ""}`,
    };
    let length = 0;
    let tokens = 0;
    if (!table && state.notes.length === 0) {
      // Bez ičeg nađenog model bi odgovorio iz glave, a to ovde ne sme da izgleda kao rezultat pretrage.
      yield { type: "text", text: `Na internetu nisam našla ništa pouzdano o ovome.${state.queries.length > 0 ? ` Tražila sam: ${state.queries.slice(0, 6).join(", ")}.` : ""} Probaj da zadatak napišeš drugim rečima ili užim pitanjem.` };
      return this.end(shown, "ništa nije nađeno", false);
    }
    for (const model of settings.model.id === MAIN_MODEL.id ? [MAIN_MODEL] : [settings.model, MAIN_MODEL]) {
      try {
        for await (const part of streamAnswer({ ...settings, planner: settings.planner && { ...settings.planner, changes: null, jobs: null, docs: null, whyNoChanges: FROM_RESULTS }, model, chatId, turns, summary, today, log, findings }, this.signal)) {
          if (part.type === "text") length += part.text.length;
          if (part.type === "usage") tokens = part.tokens;
          else yield part.type === "text" ? { ...part, text: toLatin(part.text) } : part;
        }
        break;
      } catch (error) {
        // Drugi model je često pretrpan, a posao je već urađen.
        if (this.signal.aborted || length > 0 || model.id === MAIN_MODEL.id) throw error;
        console.error("Agent, rezultat piše glavni model:", error);
      }
    }
    if (table) {
      yield { type: "text", text: `\n\n${[table, toLeftOut(state)].filter(Boolean).join("\n\n")}` };
      yield { type: "sources", sources: tableSources(state) };
    }
    if (tokens > 0) yield { type: "usage", tokens: tokens + estimateTokens(table.length) };
    await this.end(shown, "");
  }

  async suggestTodos() {
    const material = `The user's request: ${this.input.turns.at(-1)!.content}\n\nGoal: ${this.state.goal}\n\n${toTable(this.state)}\n\nNotes:\n${this.state.notes.map(({ text }) => `- ${text}`).join("\n")}`;
    try {
      const { tasks } = await this.ask(TODOS_SHAPE, todosRules(this.input.today), material);
      this.state.todos = tasks.slice(0, MAX_TODOS).flatMap(({ title, date }) => (title.trim() ? { title: cleanValue(title), date: isDay(date) && date >= this.input.today ? date : null } : []));
    } catch (error) {
      this.signal.throwIfAborted();
      console.error("Agent, obaveze:", error);
    }
  }
}

function toState(plan: Plan, previous: AgentState | null): AgentState {
  const isList = plan.kind === "list";
  const base = plan.use_previous ? previous : null;
  const columns = isList ? [...new Set([...(base?.columns ?? []), ...withoutEmpty(plan.columns)])].slice(0, MAX_COLUMNS) : [];
  const state = newState({
    goal: cleanValue(plan.goal), kind: plan.kind, columns,
    target: isList ? Math.min(MAX_ROWS, Math.max(1, plan.target)) : 0, canExceed: isList && plan.more_is_better,
    plan: withoutEmpty(plan.steps).slice(0, 6), doneWhen: cleanValue(plan.done_when), wantsTodos: plan.wants_tasks,
  });
  if (base) {
    // Nova pitanja o istom spisku nastavljaju od nađenog. Nove kolone kreću prazne.
    state.rows = base.rows.map((row) => ({ ...row, tries: 0, values: columns.map((column) => row.values[base.columns.indexOf(column)] ?? "") }));
    state.notes = base.notes;
    state.pages = base.pages;
    state.queries = base.queries;
  }
  for (const fact of plan.facts) addNote(state, fact, null);
  return state;
}

function applyAction(state: AgentState, status: AgentStatus, { dropped, added }: AgentAction, cap: number) {
  state.limit = state.credits + cap;
  state.problem = "";
  for (const step of state.steps) if (step.state === "running") Object.assign(step, { state: "failed", detail: "prekinuto" });
  if (status === "review") {
    for (const row of state.rows) {
      const isDropped = dropped.includes(row.id);
      if (isDropped && !row.isDropped) row.reason = "";
      row.isDropped = isDropped;
    }
    // Ono što je korisnik dodao sam dolazi prvo na red.
    const own = added.flatMap((name) => addRow(state, cleanValue(name), Infinity) ?? []);
    state.rows = [...own, ...state.rows.filter((row) => !own.includes(row))];
    const kept = Math.max(1, activeRows(state).length);
    state.target = state.canExceed ? Math.min(state.target, kept) : kept;
    state.isReviewed = true;
  } else if (unfinishedRows(state).length === 0 && !(state.canExceed && spareRows(state).length > 0)) {
    // „Nastavi“ znači da i ono što dvaput nije nađeno vredi probati još jednom.
    for (const row of activeRows(state)) row.tries = Math.min(row.tries, 1);
  }
}

/**
 * Vodi posao od pitanja do odgovora. Bez teksta se završava kad čeka korisnika ili kad je zaustavljen: tada je stanje
 * sačuvano, a `onTask` ga je javio. Na pitanje koje ne traži istraživanje odgovara kao i bez agenta.
 */
export async function* runAgent(input: Input, onTask: (task: AgentTask) => void, stop: AbortSignal): AsyncGenerator<AnswerPart> {
  const { chatId, questionId, turns, summary, today, log, settings, showPlan, action } = input;
  const signal = AbortSignal.any([stop, AbortSignal.timeout(AGENT_TIMEOUT)]);
  const heartbeat = questionId === null ? undefined : setInterval(() => void keepBusy(chatId).catch((error) => console.error("Agent:", error)), 60_000);
  let agent: Agent | null = null;
  let hasText = false;
  try {
    const saved = questionId ? await readTask(questionId) : null;
    let state: AgentState;
    if (saved && action && action.type !== "replan") {
      state = saved.state;
      applyAction(state, saved.status, action, settings.creditCap);
    } else {
      yield { type: "searching" };
      const previous = questionId ? await readPreviousTask(chatId, questionId) : null;
      const rules = [
        planRules(today, previous ? describePrevious(previous) : ""), describePersonal(settings), summary && `Notes about the earlier part of the conversation:\n${summary}`,
      ].filter(Boolean).join("\n\n");
      const old = saved?.state;
      const note = old && action
        ? replanNote(JSON.stringify({ goal: old.goal, kind: old.kind, target: old.target, more_is_better: old.canExceed, columns: old.columns, steps: old.plan, done_when: old.doneWhen }), action.text)
        : PLAN_NOTE;
      const planner = new Agent(input, newState({ goal: "", kind: "report", target: 0, canExceed: false, columns: [], plan: [], doneWhen: "", wantsTodos: false }), signal, onTask);
      const plan = await planner.ask(PLAN_SHAPE, rules, note, { think: true, turns: turns.slice(-PLAN_TURNS) });
      // Posao nema koga da pita, pa tada odgovara iz obične pretrage.
      const isQuestion = questionId !== null && plan.mode === "ask" && plan.question.trim() !== "";
      if (!action && (isQuestion || plan.mode === "answer" || (questionId === null && plan.mode === "ask"))) {
        if (questionId) await deleteTask(questionId);
        hasText = true;
        if (isQuestion) yield { type: "text", text: cleanValue(plan.question) };
        else yield* streamAnswer({ ...settings, chatId, turns, summary, today, log }, signal);
        return;
      }
      state = toState(plan, previous);
      state.limit = settings.creditCap;
    }

    agent = new Agent(input, state, signal, onTask);
    if (showPlan && (!action || action.type === "replan")) return await agent.save("plan");
    await agent.save("running");
    if (action?.type !== "write" && (await agent.work())) return await agent.save("review");
    for await (const part of agent.write()) {
      hasText ||= part.type === "text";
      yield part;
    }
    if (state.wantsTodos && questionId) await agent.suggestTodos();
    if (agent.isMonthSpent) state.problem = "Nema više Tavily kredita za ovaj mesec.";
    const isUnfinished = state.kind === "report" || unfinishedRows(state).length > 0 || activeRows(state).length < state.target;
    const isWaiting = action?.type !== "write" && state.canExceed && spareRows(state).length > 0;
    await agent.save((agent.left < 1 && isUnfinished) || isWaiting ? "limited" : "done");
  } catch (error) {
    if (!agent) throw error;
    if (!stop.aborted) console.error("Agent:", error);
    for (const step of agent.state.steps) if (step.state === "running") Object.assign(step, { state: "failed", detail: "prekinuto" });
    agent.state.problem = stop.aborted ? "" : error instanceof RajkaError ? error.message : signal.aborted ? "Posao je trajao predugo, pa je zaustavljen." : "Nešto nije u redu sa vezom ili AI servisom.";
    await agent.save(stop.aborted ? "stopped" : "failed");
    if (hasText || questionId === null) throw error;
  } finally {
    clearInterval(heartbeat);
  }
}
