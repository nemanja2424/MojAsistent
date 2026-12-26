import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import type { AnswerLog } from "./answer-info";
import type { Day } from "./day";
import { RajkaError } from "./rajka-error";
import { describePages, isNone, parseLinks, parseSearches, type Page } from "./search-text";
import { CreditLimitError, crawlSite, mapSite, readLinks, research, searchWeb, type Research } from "./tavily";
import { crawlCredits, findWebChoice, leastCredits, mapCredits, pagesWithin, WEB_CREDITS, WEB_LIMITS, type WebMode } from "./web-modes";

// Šta NVIDIA model dobija sa interneta pre nego što odgovori. Model prvo kaže šta mu treba, a aplikacija to donese.

/** Pita brz model šta da se donese. `note` ide uz poslednje pitanje. */
type AskPlan = (rules: string, note: string) => Promise<string>;
/** `cap` je najviše kredita za ovo pitanje. */
type Options = { mode: Exclude<WebMode, "off" | "agent">; cap: number; log: AnswerLog; today: Day; askPlan: AskPlan; signal: AbortSignal };
type Progress = { type: "searching" } | { type: "thinking" };
/** `note` ide uz pitanje. Prazna je kad internet nije bio potreban. */
export type Findings = { pages: Page[]; note: string };

const PLAN_START = (today: Day) =>
  `You prepare work for the assistant that will answer the user after you. Today is ${today}. You never answer the user yourself.

If the latest message only asks to try again or to go on (for example "hajde sada", "probaj ponovo"), or complains that the web did not work, treat the last request that was not fulfilled as the latest message. The web works now: earlier messages saying that it is unavailable, or that a limit blocks it, are out of date.
`;

const searchRules = (today: Day, max: number) => `${PLAN_START(today)} You choose what to look up on the web.

Reply only with searches, one per line, at most ${max}, in this form:
place | time | query

- place: rs for anything about Serbia and the region, including people, companies, shops and laws from there, with the query in Serbian; world for everything else, with the query in English.
- time: now for values that keep changing (prices, exchange rates, weather, opening hours, standings); day, week, month or year for news and events from that period; any for the rest.
- query: 2 to 10 words, as typed into a search engine, with full names. Take what is missing from the conversation or the attachments, so that the query makes sense alone.
- One search is usually enough. Write more only for separate things, for example when comparing.
- Search when the user asks for it, when the answer needs fresh or local information, and for people, companies, products and places that are not widely known.
- Reply NONE for conversation, writing, translation, calculation, well-known facts that do not change, and work on the user's own text or files.
- Do not put the user's private details in a query unless they are what the user wants looked up.

Examples:
rs | now | srednji kurs evra NBS
rs | day | najvažnije vesti Srbija
world | any | Samsung Galaxy S25 specifications
NONE`;

const LINK_RULES = `- Write full addresses, starting with https://. Take them from the user's messages, or from links in the conversation when the user refers to one of them. Never make up an address.
- Reply NONE if the latest message does not need this, for example thanks, small talk or work on earlier text.
- Reply MISSING if it does, but it is not clear which address is meant.`;
const SITE_RULE = "- If the user names a website or institution without its address, use its official address only if you are sure of it.";

const RULES = {
  extract: `You choose which web pages to read. Reply only with their addresses, one per line, at most ${WEB_LIMITS.links}.\n${LINK_RULES}`,
  map: `You choose the website whose pages will be listed. Reply only with one address: of the site, or of its section the user is interested in.\n${LINK_RULES}\n${SITE_RULE}`,
  crawl: `You choose the website to read and what to look for on it. Reply only with one line, in this form:
address | what to look for, in one sentence that makes sense without the conversation
${LINK_RULES}\n${SITE_RULE}`,
  research: `You write the task for a web researcher. Reply only with the task: one to three full sentences, in the language of the user, with everything from the conversation that matters (names, place, period, what to compare). The researcher does not see the conversation.
- Research is expensive. Reply NONE if the latest message is not a topic to research: thanks, small talk, writing, translation, calculation, or a question that the conversation already answers.
- Do not include the user's private details unless they are what the user wants researched.`,
};

const PLAN_NOTE = "[Do not answer the message above. Reply only in the form you were given.]";
const CITE_NOTE = "[Answer the message above. Right after each claim taken from a result put its mark, for example [S1].]";
const MAP_NOTE =
  "[Answer the message above. The results are the pages found on the website, without their text, and there may be more of them. List the useful ones by what they are about, each with its mark, for example [S1]. Do not claim to know what is written on them.]";
const RESEARCH_NOTE =
  "[Answer the message above from the research report. Here a longer, well organized answer is welcome. Numbers such as [1] in the report belong to its own list: instead of them put the mark of the source with the same address, for example [S1], right after the claim.]";
const MISSING_NOTE =
  "[The app is set to read a website or a link, but it is not clear which one. If the message above needs it, ask the user for the address in one sentence.]";

/** Ovo kaže aplikacija, a ne model, jer ga model ume pogrešno da prepriča. */
const capError = (mode: WebMode, cap: number) =>
  new RajkaError(
    `Za opciju „${findWebChoice(mode).name}“ granica mora da bude bar ${leastCredits(mode)} kredita po pitanju, a sada je ${cap}. Povećaj je u meniju globusa, pa pokušaj ponovo.`,
  );

const reasonFor = (error: unknown) =>
  error instanceof CreditLimitError ? "there are not enough free credits left for this month" : "it did not work this time";
const problemNote = (reason: string) =>
  `[The web is not available: ${reason}. If the message above needs it, say that in one sentence and answer what you can without it.]`;

/** Dok se čeka, javlja da posao traje, da se odgovor ne prekine zbog tišine. */
async function* wait<T>(work: Promise<T>): AsyncGenerator<Progress, T> {
  const finished = work.then(() => true, () => true);
  do yield { type: "searching" };
  while (!(await Promise.race([finished, sleep(10_000, false, { ref: false })])));
  return work;
}

/** Traži jednom, a ako odgovora nema među nađenim, još jednom drugim rečima. */
async function* search({ mode, cap, log, today, askPlan, signal }: Options): AsyncGenerator<Progress, Findings> {
  const depth = mode === "advanced" ? "advanced" : "search";
  const pages = new Map<string, Page>();
  let left = Math.min(WEB_LIMITS.searches, Math.floor(cap / WEB_CREDITS[depth]));
  let hasSearched = false;
  let problem = "";
  for (let round = 0; round < 2 && (left > 0 || round === 0) && !problem; round++) {
    const found =
      hasSearched &&
      `${describePages([...pages.values()])}\n\n[These results were already found. If they answer the message above, reply NONE. If the answer is missing, write new searches with other words.]\n`;
    let searches;
    try {
      searches = parseSearches(await askPlan(searchRules(today, Math.max(1, left)), `${found || ""}${PLAN_NOTE}`), Math.max(1, left));
    } catch (error) {
      signal.throwIfAborted();
      console.error("Izbor pretrage:", error);
      problem = reasonFor(error);
      break;
    }
    if (searches.length === 0) break;
    if (left === 0) throw capError(mode, cap);
    log.lookups.push(...searches.map(({ query }) => query));
    const outcomes = yield* wait(Promise.allSettled(searches.map((item) => searchWeb(item, depth, log, signal))));
    signal.throwIfAborted();
    for (const outcome of outcomes) {
      if (outcome.status === "fulfilled") {
        hasSearched = true;
        for (const page of outcome.value) if (!pages.has(page.url)) pages.set(page.url, page);
      } else if (outcome.reason instanceof RajkaError) throw outcome.reason;
      else {
        console.error("Pretraga:", outcome.reason);
        problem = reasonFor(outcome.reason);
      }
    }
    left -= searches.length;
    yield { type: "thinking" };
  }
  if (!hasSearched) return { pages: [], note: problem && problemNote(problem) };
  return { pages: [...pages.values()], note: `${describePages([...pages.values()])}\n\n${CITE_NOTE}` };
}

/** Čita linkove ili sajt, ili naručuje istraživanje. */
async function* open(mode: Exclude<Options["mode"], "search" | "advanced">, { cap, log, today, askPlan, signal }: Options): AsyncGenerator<Progress, Findings> {
  const isResearch = mode === "research" || mode === "deep";
  try {
    const plan = await askPlan(`${PLAN_START(today)} ${RULES[isResearch ? "research" : mode]}`, PLAN_NOTE);
    if (isNone(plan)) return { pages: [], note: "" };
    const links = parseLinks(plan, mode === "extract" ? WEB_LIMITS.links : 1);
    if (!isResearch && links.length === 0) return { pages: [], note: MISSING_NOTE };
    const limit =
      mode === "map" ? pagesWithin(cap, WEB_LIMITS.mapPages, mapCredits)
      : mode === "crawl" ? pagesWithin(cap, WEB_LIMITS.crawlPages, crawlCredits)
      : cap >= WEB_CREDITS[mode] ? 1 : 0;
    if (limit === 0) throw capError(mode, cap);

    const task = plan.replace(/\s+/g, " ").trim().slice(0, 1500);
    const wanted = plan.split("|").slice(1).join(" ").replace(/\s+/g, " ").trim().slice(0, 400);
    log.lookups.push(...(isResearch ? [task] : links), ...(mode === "crawl" ? [wanted] : []));
    const start = async (): Promise<Research> => {
      if (isResearch) return research(task, mode, log, signal);
      if (mode === "extract") return { report: "", pages: await readLinks(links, log, signal) };
      if (mode === "map") return { report: "", pages: await mapSite(links[0], limit, log, signal) };
      return { report: "", pages: await crawlSite(links[0], wanted || "Main information about this website", limit, log, signal) };
    };
    const { report, pages } = yield* wait(start());
    yield { type: "thinking" };
    const request = mode === "map" ? MAP_NOTE : isResearch ? RESEARCH_NOTE : CITE_NOTE;
    return { pages, note: `${describePages(pages, report)}\n\n${request}` };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof RajkaError) throw error;
    console.error(`Internet (${mode}):`, error);
    return { pages: [], note: problemNote(reasonFor(error)) };
  }
}

/** Kad internet ne radi, Rajka odgovara bez njega i to kaže. */
export const findPages = (options: Options): AsyncGenerator<Progress, Findings> =>
  options.mode === "search" || options.mode === "advanced" ? search(options) : open(options.mode, options);
