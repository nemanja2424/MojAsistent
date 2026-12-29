import "server-only";
import { runAgent } from "./agent";
import type { AgentAction, AgentTask } from "./agent-state";
import { newLog, summarizeLog } from "./answer-info";
import { describeApp } from "./app-guide";
import { findEffort, type ChatModel } from "./chat-models";
import type { ChatEvent } from "./chat-stream";
import { finishAnswer, runningAnswers, setFirstTitle, suggestChannel, summarizeIfFull, updateNotes, type Started } from "./chats";
import type { Day } from "./day";
import { wakeJobs } from "./jobs";
import { HANDED_OUT, jobWeb, NO_JOBS_RULE, type HandOff, type JobChoice } from "./jobs-text";
import { findMemories, getMemories, saveMemories } from "./memory";
import { chooseMemories } from "./memory-rules";
import { openPlanner, type ChangeRequest } from "./planner";
import { fixVisuals, streamAnswer, suggestTitle, type AnswerSettings } from "./rajka";
import { RajkaError } from "./rajka-error";
import { MEMORIES_IN_PROMPT, type RajkaSettings } from "./rajka-settings";
import type { User } from "./session";
import { getHasChannels } from "./settings";
import { AGENT_SOURCES, cleanLinks, toSources, type Source } from "./sources";
import { describePlace } from "./talk-text";
import { getChannels, getTalks } from "./talks";

// Ceo tok jednog odgovora, od onoga što Rajka sme da vidi do upisa u bazu. Zovu ga pitanje iz chata (`api/rajka`)
// i nastavak posle poslova u pozadini (`job-runner.ts`), pa ovde nema ničega što zavisi od zahteva iz pregledača.

/** Kome se pamti i posle kog modela, ili null kad se ne pamti. */
type Memory = { user: User; model: ChatModel; channels: { id: string; name: string; purpose: string }[] } | null;
type Options = Pick<AnswerSettings, "model" | "web" | "spoken" | "language"> & {
  /** Izabran model, kad umesto njega ovog puta odgovara drugi. */
  chosenModel: ChatModel;
  /** Uključena ikonica prozora. */
  guide: boolean;
  /** Šta je izabrano u razgovoru. Sa tim rade i poslovi koje zada, pa se `choice.web` razlikuje od `web` kad za sam odgovor internet ne treba. */
  choice: JobChoice;
  /** Nastavlja se istraživanje sa kartice u razgovoru, pa tada nema poslova. */
  isTask: boolean;
  settings: RajkaSettings;
};
/** Kad Rajka nastavlja posle poslova: šta je korisnik tražio, i koji je ovo krug. */
type Continuing = { request: string; changedIn: string[]; canDelegate: boolean } | null;

/** Šta Rajka u ovom razgovoru zna i sme. Poslednja poruka u `started.turns` je ona na koju odgovara. */
export async function prepareAnswer(
  user: User,
  today: Day,
  started: Started,
  mode: ChangeRequest["mode"],
  { model, web, spoken, language, chosenModel, guide, choice, isTask, settings }: Options,
  continuing: Continuing = null,
): Promise<{ options: AnswerSettings; memory: Memory }> {
  const { chatId, questionId, kind, turns } = started;
  const isShared = !started.isPrivate;
  // Zajednički chat čitaju i drugi, a inkognito ne ostavlja trag.
  const canRemember = settings.remembers && !isShared && !started.isIncognito;
  const seesChats = settings.seesChats && !started.isIncognito;
  const known = canRemember ? (await getMemories(user)).map(({ content }) => content) : [];
  // Kad je zapamćeno mnogo, uz pitanje ide samo ono što mu je blizu, a ostalo Rajka nalazi pretragom.
  const { chosen: near, rest } = chooseMemories(known, turns.slice(-5).map(({ content }) => content).join("\n"), MEMORIES_IN_PROMPT);
  // U zajedničkom razgovoru ispred poruke stoji ime.
  const said = isShared ? turns.map(({ content, ...turn }) => ({ ...turn, content: turn.role === "user" ? content.replace(/^[^:\n]{1,60}: /, "") : content })) : turns;
  const when: HandOff | null = kind === "chat" || isTask || (continuing && !continuing.canDelegate) ? null : continuing ? "next" : "always";
  // U kanalu i u „Sve“ se dopisuje i zadaje, pa odgovara odmah i kratko: bez pretrage, prikaza i dugog razmišljanja. Ono što je izabrano koriste poslovi.
  const isChat = kind !== "chat" && !isTask;
  // Šta je traženo gleda se po korisnikovoj poruci, a ne po rezultatima poslova, u kojima ima i teksta sa interneta.
  const asked = continuing ? [{ role: "user" as const, content: continuing.request, files: [] }] : said;
  const [hasChannels, planner, channels, talks] = await Promise.all([
    getHasChannels(),
    openPlanner(user, today, isShared, {
      seesTasks: settings.seesPlanner,
      request: settings.seesPlanner && settings.changesPlanner ? { questionId, changedIn: continuing?.changedIn ?? [questionId], mode, turns: asked } : null,
      talks: seesChats ? { chatId, questionId, memories: rest } : null,
      jobs: kind === "chat" ? null : { chatId, delegation: when && { when, choice } },
      docs: { questionId, changedIn: continuing?.changedIn ?? [questionId], mode, turns: asked },
    }),
    canRemember && kind === "main" ? getChannels(user) : [],
    seesChats && kind === "main" ? getTalks(user, false) : [],
  ]);
  const place = [
    describePlace({ ...started, name: started.title, notes: started.summary }, talks.filter((talk) => talk.kind === "channel"), user.name),
    kind === "chat" && hasChannels && NO_JOBS_RULE,
  ].filter(Boolean).join("\n\n");
  return {
    options: {
      model, think: choice.think && !isChat, effort: isChat && choice.effort ? findEffort(model, "low") : choice.effort, web: isChat ? "off" : web,
      visuals: choice.visuals && !spoken && !isChat, creditCap: choice.creditCap, guide: guide ? describeApp({ ...user, settings, hasChannels, hasDocs: Boolean(planner?.docs) }) : null, spoken, planner, place, isChat,
      memories: canRemember ? near : null, about: started.isIncognito ? "" : settings.about, rules: settings.rules, answerLength: settings.answerLength,
      ...(language && { language }),
    },
    // Posle poslova nema nove korisnikove poruke iz koje bi se nešto zapamtilo.
    memory: canRemember && !continuing ? { user, model: chosenModel, channels } : null,
  };
}

type Extra = {
  ownerId: string;
  /** „Rajka istražuje“: izbor sa kartice i da li prvo pokazuje plan. */
  task: { action: AgentAction | null; showPlan: boolean };
  /** Nastavak posle poslova. `round` je krug koji bi počeo novom podelom, a `extraTokens` ono što ne ostaje u razgovoru. */
  after: { groupId: string; round: number; extraTokens: number; sources: Source[] } | null;
};
/** `text` je prazan kad odgovora nema. */
export type Outcome = { answerId: string | null; text: string; problem: string; isStopped: boolean; hasJobs: boolean };

/** Nikad ne baca grešku: sve što pođe po zlu stiže kao događaj, i kao `problem`. */
export async function writeAnswer(started: Started, today: Day, options: AnswerSettings, memory: Memory, { ownerId, task, after }: Extra, send: (event: ChatEvent) => void): Promise<Outcome> {
  const { chatId, questionId, kind, turns } = started;
  // Beleške kanala su već u uputstvu, uz ostalo o njemu.
  const summary = kind === "channel" ? "" : started.summary;
  const controller = new AbortController();
  runningAnswers.set(chatId, controller);
  let text = "";
  let isPartial = false;
  let tokens = 0;
  let sources: Source[] = [];
  const log = newLog();
  const agent: { task: AgentTask | null } = { task: null };
  const startedAt = Date.now();
  let firstWordMs: number | null = null;
  let problem = "Zaustavljeno pre odgovora.";
  let hasFailed = false;
  const outcome = (change: Partial<Outcome>): Outcome => ({ answerId: null, text: "", problem: "", isStopped: controller.signal.aborted, hasJobs: false, ...change });
  // Kreće odmah, da bude gotovo kad i odgovor. Upisuje se tek uz sačuvan odgovor.
  const found = memory && findMemories({ ...memory, today, turns });
  try {
    send({ type: "start", chatId, questionId });
    try {
      const talk = { turns, chatId, summary, today, log };
      const onTask = (next: AgentTask) => {
        agent.task = next;
        send({ type: "task", task: next });
      };
      const parts =
        options.web === "agent"
          ? runAgent({ ...talk, questionId, settings: options, ...task }, onTask, controller.signal)
          : streamAnswer({ ...talk, ...options }, controller.signal);
      for await (const part of parts) {
        if (part.type === "sources") sources = toSources([...sources, ...part.sources], agent.task ? AGENT_SOURCES : undefined);
        else if (part.type === "cut") isPartial = true;
        else if (part.type === "usage") tokens = part.tokens;
        else if (part.type === "text") {
          firstWordMs ??= Date.now() - startedAt;
          text += part.text;
          send({ type: "text", text: part.text });
        } else send({ type: part.type });
      }
      if (!text.trim() && options.planner?.jobs?.list.length) text = HANDED_OUT;
      if (!text.trim()) problem = "Rajka nije napisala odgovor. Pokušaj ponovo.";
      else if (options.visuals && !isPartial) text = await fixVisuals(text, options.model, log, controller.signal);
    } catch (error) {
      isPartial = true;
      hasFailed = true;
      if (!controller.signal.aborted) problem = error instanceof RajkaError ? error.message : "Nešto nije u redu. Pokušaj ponovo.";
    }
    runningAnswers.delete(chatId);

    const { model, think, effort, visuals, guide, web, planner } = options;
    const handedOut = hasFailed ? null : planner?.jobs;
    const info = {
      model: model.name, provider: model.provider, think: model.provider === "nvidia" && think, effort, visuals, guide: guide !== null, web,
      ...summarizeLog(log), ...(agent.task && { credits: agent.task.state.credits }), firstWordMs, totalMs: Date.now() - startedAt,
    };
    const answer = cleanLinks(text.trim());
    if (after && !handedOut?.list.length) sources = toSources([...sources, ...after.sources]);
    // Posle prekida se ništa ne pokreće: odgovor možda i nije rekao šta je zadato.
    const jobs = handedOut && handedOut.list.length > 0
      ? { list: handedOut.list, round: after?.round ?? 1, ownerId, choice: { ...handedOut.choice, web: jobWeb(handedOut.choice.web, handedOut.list.length === 1 && !after) } }
      : null;
    const answerId = await finishAnswer(chatId, questionId, {
      text: answer, isPartial, tokens: after ? Math.max(0, tokens - after.extraTokens) : tokens, sources, info, jobs, after: after && { groupId: after.groupId, startedAt },
    });
    if (!answerId && agent.task && !text.trim()) {
      send({ type: "paused" });
      return outcome({});
    }
    if (!answerId) {
      const message = text.trim() ? "Ovaj chat više nije dostupan." : problem;
      send({ type: "error", message });
      return outcome({ problem: message });
    }
    send({ type: "done", answerId, isPartial });
    // Razgovor je slobodan, pa mogu da krenu novi poslovi, ili zaključak koji je čekao na ovaj odgovor.
    wakeJobs();
    // Ide uporedo sa imenom i sažimanjem, a ne baca grešku.
    const remembering = memory && found?.then(async ({ steps, channelId }) => {
      if (channelId) await suggestChannel(answerId, channelId).catch((error) => console.error("Predlog kanala:", error));
      if ((await saveMemories(memory.user, answerId, steps)) || channelId) send({ type: "memory" });
    });
    if (!started.title) {
      const title = await suggestTitle([...turns, { role: "assistant" as const, content: text, files: [] }].slice(0, 6)).catch(() => null);
      if (title) {
        await setFirstTitle(chatId, title);
        send({ type: "title" });
      }
    }
    if (kind === "channel" ? await updateNotes(chatId, options.model) : await summarizeIfFull(chatId, kind, options.model)) send({ type: "summary" });
    await remembering;
    return outcome({ answerId, text: answer, hasJobs: jobs !== null });
  } catch (error) {
    console.error("Rajka:", error);
    const message = "Odgovor nije sačuvan. Pokušaj ponovo.";
    send({ type: "error", message });
    return outcome({ problem: message });
  } finally {
    if (runningAnswers.get(chatId) === controller) runningAnswers.delete(chatId);
  }
}
