import { MAX_ROWS, type AgentAction } from "@/lib/agent-state";
import { AGENT_BUSY_SECONDS, deleteTask } from "@/lib/agent-tasks";
import { prepareAnswer, writeAnswer } from "@/lib/answer";
import { findEffort, MAIN_MODEL, type ChatModel } from "@/lib/chat-models";
import { findAvailableModel } from "@/lib/chatgpt";
import type { ChatEvent } from "@/lib/chat-stream";
import { FileError, readAttachments, type Attachment } from "@/lib/chat-upload";
import { ChatError, startAnswer, type Question, type Started } from "@/lib/chats";
import { MAX_FILE_BYTES, MAX_FILES, MAX_VIDEO_BYTES } from "@/lib/chat-files";
import { waitForConclusion } from "@/lib/jobs";
import { answerTimeout, FIX_TIMEOUT } from "@/lib/rajka";
import { getUser } from "@/lib/session";
import { getRajkaSettings, getToday } from "@/lib/settings";
import { isId, MAX_MESSAGE } from "@/lib/validation";
import { findCreditCap, findWebChoice, type WebMode } from "@/lib/web-modes";

/** Chat ostaje zauzet malo duže od najdužeg odgovora i ispravke prikaza, za slučaj da se server ugasi usred njega. */
const busySeconds = (model: ChatModel, web: WebMode) => {
  const seconds = (answerTimeout(model, web) + FIX_TIMEOUT) / 1000 + 30;
  // Istraživanje se usput javlja, pa vreme samo produžava.
  return web === "agent" ? Math.max(AGENT_BUSY_SECONDS, seconds) : seconds;
};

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
    if (question.mode === "send" && question.chatId) await waitForConclusion(question.chatId);
    started = await startAnswer(user, { ...question, files, choice: { model: model.id, effort, think }, options: action ? null : { web: question.web, creditCap, visuals, guide } }, model.contextLimit, busySeconds(model, web));
  } catch (error) {
    if (error instanceof ChatError) return new Response(error.message, { status: 409 });
    throw error;
  }
  // Na isto pitanje se sada odgovara bez agenta, pa njegov raniji posao više ne važi. U kanalima on radi samo u pozadini.
  if (question.mode !== "send" && !action && (web !== "agent" || started.kind !== "chat")) await deleteTask(started.questionId);

  const { options, memory } = await prepareAnswer(user, today, started, question.mode, {
    model: worker, chosenModel: model, choice: { model: model.id, effort, think, visuals, web, creditCap }, web, guide, spoken, isTask: action !== null, settings,
  });

  const encoder = new TextEncoder();
  let isGone = false;
  const body = new ReadableStream<Uint8Array>({
    start(output) {
      const send = (event: ChatEvent) => {
        if (!isGone) output.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      // Ne čeka se ovde: odgovor nastaje i kad se telefon zaključa ili se otvori druga strana.
      void writeAnswer(started, today, options, memory, { ownerId: user.id, task: { action, showPlan: settings.showPlan }, after: null }, send).finally(() => {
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
