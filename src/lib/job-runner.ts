import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { runAgent } from "./agent";
import { prepareAnswer, writeAnswer } from "./answer";
import { newLog, summarizeLog } from "./answer-info";
import { estimateTokens } from "./chat-memory";
import { detectLanguage } from "./chat-text";
import { findAvailableModel } from "./chatgpt";
import { finishAnswer, getJobFiles, startFollowUp } from "./chats";
import {
  claimJobs, findReady, finishJob, getResults, isChatPrivate, keepAlive, postponeJob, recoverLost, releaseGroup, runningJobs, saveProgress, setWaker,
  type ClaimedJob, type ReadyGroup,
} from "./jobs";
import { describeFinished, describeJobPlace, MAX_JOB_ROUNDS, MAX_RUNNING, trackSteps, usedSources, type JobChoice } from "./jobs-text";
import { notifyUser } from "./notifier";
import { openPlanner } from "./planner";
import { answerTimeout, FIX_TIMEOUT, fixVisuals, streamAnswer, type AnswerSettings } from "./rajka";
import { RajkaError } from "./rajka-error";
import { getRajkaSettings, getToday } from "./settings";
import { AGENT_SOURCES, cleanLinks, toSources, type Source } from "./sources";
import { previewOf } from "./talk-text";
import { findUser } from "./users";

// Izvodi poslove u pozadini. Radi u samoj aplikaciji: pokreće ga `src/instrumentation.ts` kad se server upali.
// Sve što treba da zna je u bazi, pa se posle gašenja servera nastavlja samo.

/** Na ovoliko se javlja da poslovi rade i gleda da li ima novih. Uz to ga nov ili završen posao probudi odmah. */
const CHECK_EVERY = 20_000;
/** Toliko puta se pokušava posao ili zaključak koji nije uspeo, npr. kad je servis pretrpan. */
const MAX_ATTEMPTS = 3;
const RETRY_SECONDS = 40;
/** Istraživanje i izveštaj troše mnogo kredita, pa se ne ponavljaju sami. */
const attemptsFor = ({ web }: JobChoice) => (web === "agent" || web === "research" || web === "deep" ? 1 : MAX_ATTEMPTS);
/** Najčešće ovoliko retko se upisuje tekst koji nastaje. Nov korak se upisuje odmah. */
const SAVE_EVERY = 2500;
const GONE_MODEL = "Izabrani model više nije dostupan. Izaberi drugi u kanalu, pa ponovo zadaj ovaj posao.";

/** Podele za koje se upravo piše zaključak. */
const closing = new Set<string>();

const problemOf = (error: unknown) => (error instanceof RajkaError ? error.message : "Nešto nije u redu. Pokušaj ponovo.");

async function runJob(job: ClaimedJob) {
  const { id, task, attempts, chatId, questionId, ownerId, choice, chat } = job;
  const controller = new AbortController();
  runningJobs.set(id, controller);
  const { signal } = controller;
  const log = newLog();
  const { steps, update } = trackSteps();
  const startedAt = Date.now();
  let text = "";
  let sources: Source[] = [];
  let isCut = false;
  let firstWordMs: number | null = null;
  try {
    const [user, model] = await Promise.all([findUser(ownerId), findAvailableModel(choice.model)]);
    const infoOf = () => ({
      model: model!.name, provider: model!.provider, think: model!.provider === "nvidia" && choice.think, effort: choice.effort, visuals: choice.visuals, guide: false,
      web: choice.web, ...summarizeLog(log), firstWordMs, totalMs: Date.now() - startedAt,
    });
    if (!user || !model) {
      const info = { model: "", provider: "nvidia" as const, think: false, effort: null, visuals: false, web: choice.web, ...summarizeLog(log), firstWordMs, totalMs: 0 };
      return await finishJob(id, { state: "failed", steps, result: "", sources: [], info, problem: GONE_MODEL });
    }
    let savedAt = 0;
    const save = async () => {
      savedAt = Date.now();
      // Zaustavljen je ili obrisan.
      if (!(await saveProgress(id, steps, text.trim()))) controller.abort();
    };
    try {
      await save();
      const [today, settings, attached] = await Promise.all([getToday(user), getRajkaSettings(user), getJobFiles(chatId, questionId, task)]);
      // Raniju sliku je možda gledao drugi model.
      const files = attached.filter(({ kind }) => (kind !== "image" && kind !== "video") || model.media[kind] > 0);
      const isShared = !chat.isPrivate;
      const planner = await openPlanner(user, today, isShared, {
        seesTasks: settings.seesPlanner, request: null,
        // Posao ne vidi razgovor iz kog je, pa sme da pretražuje i njega.
        talks: settings.seesChats ? { chatId: "0", questionId: "0", memories: [] } : null,
        jobs: { chatId, delegation: null },
      });
      if (planner) planner.whyNoChanges = "a background job only looks and writes";
      const place = describeJobPlace({ ...chat, isOnline: choice.web !== "off", hasFiles: files.length > 0 });
      const talk = { chatId: `posao-${id}`, turns: [{ role: "user" as const, content: task, files }], summary: "", today, log };
      const isResearch = choice.web === "agent";
      const options: AnswerSettings = {
        model, think: choice.think, effort: choice.effort, visuals: choice.visuals, guide: null, web: choice.web, creditCap: choice.creditCap, spoken: false,
        planner, place, memories: null, about: isShared ? "" : settings.about, rules: settings.rules, answerLength: "detailed", isJob: true,
      };
      const onStep = () => {
        if (update(log, false)) save().catch((error) => console.error(`Posao ${id}:`, error));
      };
      const parts = isResearch ? runAgent({ ...talk, questionId: null, settings: options, showPlan: false, action: null }, onStep, signal) : streamAnswer({ ...talk, ...options }, signal);
      for await (const part of parts) {
        if (part.type === "sources") sources = toSources([...sources, ...part.sources], isResearch ? AGENT_SOURCES : undefined);
        else if (part.type === "cut") isCut = true;
        else if (part.type === "text") {
          firstWordMs ??= Date.now() - startedAt;
          text += part.text;
        }
        const hasNewStep = update(log, part.type === "text");
        if (hasNewStep || (part.type === "text" && Date.now() - savedAt > SAVE_EVERY)) await save();
      }
      signal.throwIfAborted();
      if (!text.trim()) throw new RajkaError("Rajka nije napisala rezultat.");
      if (choice.visuals && !isCut) text = await fixVisuals(text, model, log, signal);
      // Kanal je usput postao zajednički, pa se radi iz početka, bez privatnih podataka.
      if (chat.isPrivate && (await isChatPrivate(chatId)) === false) return await postponeJob(id, 0);
      await finishJob(id, { state: "done", steps, result: cleanLinks(text.trim()), sources, info: infoOf(), problem: isCut ? "Rezultat je predugačak, pa je na kraju prekinut." : "" });
    } catch (error) {
      if (signal.aborted) return;
      if (attempts < attemptsFor(choice)) return await postponeJob(id, RETRY_SECONDS * attempts);
      await finishJob(id, { state: "failed", steps, result: cleanLinks(text.trim()), sources, info: infoOf(), problem: problemOf(error) });
    }
  } catch (error) {
    // Ni upis nije uspeo. Kad prestane da se javlja, posao se sam vraća u red.
    console.error(`Posao ${id}:`, error);
  } finally {
    runningJobs.delete(id);
  }
}

/** Kad zaključak ne uspe ni posle više pokušaja, u razgovoru ostaje bar ovo. */
const failedText = (problem: string) => `Završila sam posao, ali odgovor nisam uspela da napišem: ${problem.charAt(0).toLowerCase()}${problem.slice(1)} Rezultat je u poslovima iznad, a odgovor možeš da mi zatražiš porukom.`;

/** Svi poslovi su gotovi: Rajka čita rezultate, pa piše zaključak ili deli sledeće. */
async function continueGroup({ id, chatId, chatName, ownerId, round, attempts, choice }: ReadyGroup) {
  const tell = (text: string) => notifyUser(ownerId, { title: `${chatName}: gotovo`, body: previewOf(text), url: `/agent?chat=${chatId}`, tag: `poslovi-${id}` });
  const [user, model] = await Promise.all([findUser(ownerId), findAvailableModel(choice.model)]);
  if (!user) return;
  // Bez modela se odgovor ne piše, ali se razgovor zauzima isto, da poruka o tome stane na kraj.
  const busy = model ? (answerTimeout(model, choice.web) + FIX_TIMEOUT) / 1000 + 30 : 30;
  const started = await startFollowUp(id, model?.contextLimit ?? 0, busy);
  if (!started) return;
  let problem = GONE_MODEL;
  let mayRetry = false;
  if (model) {
    try {
      const [today, settings, results] = await Promise.all([getToday(user), getRajkaSettings(user), getResults(id)]);
      const canDelegate = round < MAX_JOB_ROUNDS;
      const content = describeFinished(started.request, results, canDelegate);
      const turns = [...started.turns, { role: "user" as const, content, files: [] }];
      const { options, memory } = await prepareAnswer(user, today, { ...started, turns }, "continue", {
        model, chosenModel: model, choice, guide: false, isTask: false,
        // Rezultati su već sa interneta. ChatGPT modeli ipak smeju sami da provere, jer im pretraga ne troši kredite.
        web: model.provider === "nvidia" ? "off" : choice.web, spoken: false, settings, language: detectLanguage(started.request) ?? "sr",
      }, { request: started.request, changedIn: started.changedIn, canDelegate });
      const outcome = await writeAnswer({ ...started, turns }, today, options, memory, {
        ownerId, task: { action: null, showPlan: false },
        after: { groupId: id, round: round + 1, extraTokens: estimateTokens(content.length), sources: (text) => usedSources(text, results) },
      }, () => {});
      // Kad je podelila nove poslove, javlja se tek posle njih.
      if (outcome.answerId) return outcome.hasJobs || outcome.isStopped ? undefined : await tell(outcome.text);
      if (outcome.isStopped) return await releaseGroup(id, null);
      problem = outcome.problem;
    } catch (error) {
      console.error("Nastavak posle poslova:", error);
      problem = problemOf(error);
    }
    mayRetry = attempts + 1 < MAX_ATTEMPTS;
  }
  if (mayRetry) {
    // Razgovor se oslobađa odmah, a ne tek kad istekne vreme.
    await finishAnswer(chatId, started.questionId, { text: "", isPartial: true, tokens: 0, sources: [], info: null });
    return releaseGroup(id, RETRY_SECONDS * (attempts + 1));
  }
  const text = failedText(problem);
  await finishAnswer(chatId, started.questionId, { text, isPartial: false, tokens: 0, sources: [], info: null, after: { groupId: id, startedAt: Date.now() } });
  await tell(text);
}

let isChecking = false;
let mustRepeat = false;

/** Vraća izgubljeno u red, pokreće poslove dok ima mesta i nastavlja tamo gde su svi gotovi. */
async function check() {
  if (isChecking) {
    mustRepeat = true;
    return;
  }
  isChecking = true;
  try {
    do {
      mustRepeat = false;
      await recoverLost([...runningJobs.keys()], [...closing]);
      for (const job of await claimJobs(MAX_RUNNING)) void runJob(job).finally(check);
      for (const group of await findReady()) {
        if (closing.has(group.id)) continue;
        closing.add(group.id);
        void continueGroup(group)
          .catch((error) => console.error("Nastavak posle poslova:", error))
          .finally(() => {
            closing.delete(group.id);
            void check();
          });
      }
    } while (mustRepeat);
  } catch (error) {
    console.error("Poslovi nisu provereni:", (error as Error).message);
  } finally {
    isChecking = false;
  }
}

async function beat() {
  try {
    for (const id of await keepAlive([...runningJobs.keys()], [...closing])) runningJobs.get(id)?.abort();
  } catch (error) {
    console.error("Poslovi se nisu javili:", (error as Error).message);
  }
  await check();
}

const globalForRunner = globalThis as unknown as { isRunningJobs?: boolean };

export function startJobs() {
  if (globalForRunner.isRunningJobs) return;
  globalForRunner.isRunningJobs = true;
  // Budi ga i zahtev iz pregledača, a posao ne sme da ostane vezan za njega.
  const outside = AsyncLocalStorage.snapshot();
  setWaker(() => outside(() => void check()));
  setInterval(() => void beat(), CHECK_EVERY);
  void check();
}
