import { runAgent } from "@/lib/agent";
import { MAX_ROWS, type AgentAction, type AgentTask } from "@/lib/agent-state";
import { AGENT_BUSY_SECONDS, deleteTask } from "@/lib/agent-tasks";
import { newLog, summarizeLog } from "@/lib/answer-info";
import { findEffort, MAIN_MODEL, type ChatModel } from "@/lib/chat-models";
import { findAvailableModel } from "@/lib/chatgpt";
import type { ChatEvent } from "@/lib/chat-stream";
import { FileError, readAttachments, type Attachment } from "@/lib/chat-upload";
import {
  ChatError, finishAnswer, runningAnswers, setFirstTitle, startAnswer, suggestChannel, summarizeIfFull, updateNotes, type Question, type Started,
} from "@/lib/chats";
import type { Day } from "@/lib/day";
import { MAX_FILE_BYTES, MAX_FILES, MAX_VIDEO_BYTES } from "@/lib/chat-files";
import { findMemories, getMemories, saveMemories } from "@/lib/memory";
import { chooseMemories } from "@/lib/memory-rules";
import { openPlanner } from "@/lib/planner";
import { MEMORIES_IN_PROMPT } from "@/lib/rajka-settings";
import { describePlace } from "@/lib/talk-text";
import { getChannels, getTalks } from "@/lib/talks";
import { answerTimeout, FIX_TIMEOUT, fixVisuals, streamAnswer, suggestTitle, type AnswerSettings } from "@/lib/rajka";
import { RajkaError } from "@/lib/rajka-error";
import { describeApp } from "@/lib/app-guide";
import { getUser, type User } from "@/lib/session";
import { getRajkaSettings, getToday } from "@/lib/settings";
import { AGENT_SOURCES, cleanLinks, toSources, type Source } from "@/lib/sources";
import { isId, MAX_MESSAGE } from "@/lib/validation";
import { findCreditCap, findWebChoice, type WebMode } from "@/lib/web-modes";

/** Chat ostaje zauzet malo duže od najdužeg odgovora i ispravke prikaza, za slučaj da se server ugasi usred njega. */
const busySeconds = (model: ChatModel, web: WebMode) =>
  web === "agent" ? AGENT_BUSY_SECONDS : (answerTimeout(model, web) + FIX_TIMEOUT) / 1000 + 30;

const MAX_BODY = MAX_VIDEO_BYTES + (MAX_FILES - 1) * MAX_FILE_BYTES + 1024 * 1024;

type Asked = Omit<Question, "files" | "choice" | "options"> & { action: AgentAction | null; modelId: unknown; think: boolean; effort: unknown; visuals: boolean; guide: boolean; spoken: boolean; web: WebMode; creditCap: number };

/** Izbor sa kartice agenta. */
function readAction(input: unknown): AgentAction | null {
  if (typeof input !== "object" || input === null) return null;
  const { type, text, dropped, added } = input as Record<string, unknown>;
  if (type !== "go" && type !== "replan" && type !== "write") return null;
  const change = typeof text === "string" ? text.trim().slice(0, 1000) : "";
  if (type === "replan" && !change) return null;
  return {
    type, text: change,
    dropped: Array.isArray(dropped) ? dropped.filter((id) => Number.isInteger(id)) : [],
    added: Array.isArray(added) ? added.filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim().slice(0, 200)).slice(0, MAX_ROWS) : [],
  };
}

function readQuestion(input: unknown, hasFiles: boolean): Asked | null {
  let body: unknown;
  try {
    body = JSON.parse(String(input));
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null) return null;
  const { chatId, mode, text, model, think, effort, visuals, guide, spoken, web, creditCap, isPrivate, isIncognito, action: choice } = body as Record<string, unknown>;
  // Nastavak posla agenta je nov odgovor na isto pitanje.
  const action = body && "action" in body ? readAction(choice) : null;
  if ("action" in body && (!action || mode !== "retry")) return null;
  if (mode !== "send" && mode !== "retry" && mode !== "edit") return null;
  if (chatId !== null && !isId(chatId)) return null;
  if (chatId === null && mode !== "send") return null;
  const question = typeof text === "string" ? text.trim() : "";
  if (question.length > MAX_MESSAGE) return null;
  // Uz fajl pitanje može biti i bez teksta.
  if (!question && mode !== "retry" && !(mode === "send" && hasFiles)) return null;
  return {
    chatId, mode, text: question, action, modelId: model, think: think === true, effort, visuals: visuals === true, guide: guide === true, spoken: spoken === true,
    web: findWebChoice(web).id, creditCap: findCreditCap(creditCap), isPrivate: isPrivate !== false, isIncognito: isIncognito === true,
  };
}

/** Prima pitanje i fajlove (FormData: `question` je JSON, a `files` prilozi) i šalje odgovor dok nastaje, red po red u JSON-u (`ChatEvent`). */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return new Response("Prijava je istekla. Osveži stranu.", { status: 401 });
  if (Number(request.headers.get("content-length")) > MAX_BODY) return new Response("Fajlovi su preveliki.", { status: 400 });
  const form = await request.formData().catch(() => null);
  const uploads = form?.getAll("files").filter((file) => file instanceof File) ?? [];
  const question = readQuestion(form?.get("question"), uploads.length > 0);
  if (!question) return new Response(`Poruka može imati najviše ${MAX_MESSAGE} znakova.`, { status: 400 });

  const model = question.modelId === undefined ? MAIN_MODEL : await findAvailableModel(question.modelId);
  // Tiha zamena bi odgovor dala od modela koji nije izabran.
  if (!model) {
    return new Response("Izabrani model više nije dostupan. Izaberi drugi, pa pošalji ponovo.", { status: 409 });
  }

  let files: Attachment[];
  try {
    files = question.mode === "send" ? await readAttachments(uploads) : [];
  } catch (error) {
    if (error instanceof FileError) return new Response(error.message, { status: 400 });
    throw error;
  }

  const [today, settings] = await Promise.all([getToday(user), getRajkaSettings(user)]);
  const { think, visuals, guide, spoken, creditCap, action } = question;
  // Agent radi samo sa NVIDIA modelima. Započet posao se nastavlja i kad je u chatu u međuvremenu izabran drugi.
  const worker = action && model.provider !== "nvidia" ? MAIN_MODEL : model;
  // ChatGPT modeli imaju samo svoju pretragu, a chat i dalje pamti način izabran za NVIDIA modele.
  // Istraživanje traje predugo za razgovor glasom, pa tada samo pretražuje.
  const chosen = spoken && question.web === "agent" ? "search" : question.web;
  const web = action ? "agent" : worker.provider === "nvidia" || chosen === "off" ? chosen : "search";
  const effort = findEffort(model, question.effort);
  let started: Started;
  try {
    started = await startAnswer(user, { ...question, files, choice: { model: model.id, effort, think }, options: action ? null : { web: question.web, creditCap, visuals, guide } }, model.contextLimit, busySeconds(model, web));
  } catch (error) {
    if (error instanceof ChatError) return new Response(error.message, { status: 409 });
    throw error;
  }
  // Na isto pitanje se sada odgovara bez agenta, pa njegov raniji posao više ne važi.
  if (question.mode !== "send" && web !== "agent") await deleteTask(started.questionId);

  const isShared = !started.isPrivate;
  // Zajednički chat čitaju i drugi, a inkognito ne ostavlja trag.
  const canRemember = settings.remembers && !isShared && !started.isIncognito;
  const seesChats = settings.seesChats && !started.isIncognito;
  const known = canRemember ? (await getMemories(user)).map(({ content }) => content) : [];
  // Kad je zapamćeno mnogo, uz pitanje ide samo ono što mu je blizu, a ostalo Rajka nalazi pretragom.
  const { chosen: near, rest } = chooseMemories(known, started.turns.slice(-5).map(({ content }) => content).join("\n"), MEMORIES_IN_PROMPT);
  const memories = canRemember ? near : null;
  const [planner, channels, talks] = await Promise.all([
    openPlanner(user, today, isShared, {
      seesTasks: settings.seesPlanner,
      request: settings.seesPlanner && settings.changesPlanner ? { questionId: started.questionId, mode: question.mode, turns: started.turns } : null,
      talks: seesChats ? { chatId: started.chatId, questionId: started.questionId, memories: rest } : null,
    }),
    canRemember && started.kind === "main" ? getChannels(user) : [],
    seesChats && started.kind === "main" ? getTalks(user, false) : [],
  ]);
  const place = describePlace({ ...started, name: started.title, notes: started.summary }, talks.filter(({ kind }) => kind === "channel"), user.name);

  const encoder = new TextEncoder();
  let isGone = false;
  const body = new ReadableStream<Uint8Array>({
    start(output) {
      const send = (event: ChatEvent) => {
        if (!isGone) output.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      // Ne čeka se ovde: odgovor nastaje i kad se telefon zaključa ili se otvori druga strana.
      const { about, rules, answerLength, showPlan } = settings;
      void answer(started, today, { model: worker, think, effort, visuals: visuals && !spoken, guide: guide ? describeApp({ ...user, settings }) : null, web, creditCap, spoken, planner, place, memories, about: started.isIncognito ? "" : about, rules, answerLength }, { action, showPlan }, canRemember ? { user, model, channels } : null, send).finally(() => {
        if (!isGone) output.close();
      });
    },
    cancel() {
      isGone = true;
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

/** Nikad ne baca grešku: sve što pođe po zlu stiže kao događaj. */
async function answer(
  started: Started,
  today: Day,
  options: AnswerSettings,
  task: { action: AgentAction | null; showPlan: boolean },
  /** Kome se pamti i posle kog modela, ili null kad se ne pamti. */
  memory: { user: User; model: ChatModel; channels: { id: string; name: string; purpose: string }[] } | null,
  send: (event: ChatEvent) => void,
) {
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
  // Kreće odmah, da bude gotovo kad i odgovor. Upisuje se tek uz sačuvan odgovor.
  const found = memory && findMemories({ ...memory, today, turns });
  try {
    send({ type: "start", chatId, questionId });
    try {
      const talk = { turns, chatId, summary, today, log };
      const onTask = (task: AgentTask) => {
        agent.task = task;
        send({ type: "task", task });
      };
      const parts =
        options.web === "agent"
          ? runAgent({ ...talk, questionId, settings: options, ...task }, onTask, controller.signal)
          : streamAnswer({ ...talk, ...options }, controller.signal);
      for await (const part of parts) {
        if (part.type === "thinking" || part.type === "searching" || part.type === "looking" || part.type === "recalling" || part.type === "changing") send({ type: part.type });
        else if (part.type === "sources") sources = toSources([...sources, ...part.sources], agent.task ? AGENT_SOURCES : undefined);
        else if (part.type === "cut") isPartial = true;
        else if (part.type === "usage") tokens = part.tokens;
        else {
          firstWordMs ??= Date.now() - startedAt;
          text += part.text;
          send({ type: "text", text: part.text });
        }
      }
      if (!text.trim()) problem = "Rajka nije napisala odgovor. Pokušaj ponovo.";
      else if (options.visuals && !isPartial) text = await fixVisuals(text, options.model, log, controller.signal);
    } catch (error) {
      isPartial = true;
      if (!controller.signal.aborted) problem = error instanceof RajkaError ? error.message : "Nešto nije u redu. Pokušaj ponovo.";
    }
    runningAnswers.delete(chatId);

    const { model, think, effort, visuals, guide, web } = options;
    const info = {
      model: model.name, provider: model.provider, think: model.provider === "nvidia" && think, effort, visuals, guide: guide !== null, web,
      ...summarizeLog(log), ...(agent.task && { credits: agent.task.state.credits }), firstWordMs, totalMs: Date.now() - startedAt,
    };
    const answerId = await finishAnswer(chatId, questionId, { text: cleanLinks(text.trim()), isPartial, tokens, sources, info });
    if (!answerId && agent.task && !text.trim()) {
      send({ type: "paused" });
      return;
    }
    if (!answerId) {
      send({ type: "error", message: text.trim() ? "Ovaj chat više nije dostupan." : problem });
      return;
    }
    send({ type: "done", answerId, isPartial });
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
  } catch (error) {
    console.error("Rajka:", error);
    send({ type: "error", message: "Odgovor nije sačuvan. Pokušaj ponovo." });
  } finally {
    if (runningAnswers.get(chatId) === controller) runningAnswers.delete(chatId);
  }
}
