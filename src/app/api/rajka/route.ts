import type { ChatEvent } from "@/lib/chat-stream";
import { ChatError, finishAnswer, runningAnswers, setFirstTitle, startAnswer, type Question, type Started } from "@/lib/chats";
import type { Day } from "@/lib/day";
import { ANSWER_TIMEOUT, RajkaError, streamAnswer, suggestTitle } from "@/lib/rajka";
import { getUser } from "@/lib/session";
import { getToday } from "@/lib/settings";
import { isId, MAX_MESSAGE } from "@/lib/validation";

/** Chat ostaje zauzet malo duže od najdužeg odgovora, za slučaj da se server ugasi usred njega. */
const BUSY_SECONDS = ANSWER_TIMEOUT / 1000 + 30;

function readQuestion(body: unknown): (Question & { think: boolean }) | null {
  if (typeof body !== "object" || body === null) return null;
  const { chatId, mode, text, think } = body as Record<string, unknown>;
  if (mode !== "send" && mode !== "retry" && mode !== "edit") return null;
  if (chatId !== null && !isId(chatId)) return null;
  if (chatId === null && mode !== "send") return null;
  const question = typeof text === "string" ? text.trim() : "";
  if (mode !== "retry" && (!question || question.length > MAX_MESSAGE)) return null;
  return { chatId, mode, text: question, think: think === true };
}

/** Prima pitanje i šalje odgovor dok nastaje, red po red u JSON-u (`ChatEvent`). */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return new Response("Prijava je istekla. Osveži stranu.", { status: 401 });
  const question = readQuestion(await request.json().catch(() => null));
  if (!question) return new Response(`Poruka može imati najviše ${MAX_MESSAGE} znakova.`, { status: 400 });

  const today = await getToday(user);
  let started: Started;
  try {
    started = await startAnswer(user, question, BUSY_SECONDS);
  } catch (error) {
    if (error instanceof ChatError) return new Response(error.message, { status: 409 });
    throw error;
  }

  const encoder = new TextEncoder();
  let isGone = false;
  const body = new ReadableStream<Uint8Array>({
    start(output) {
      const send = (event: ChatEvent) => {
        if (!isGone) output.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      // Ne čeka se ovde: odgovor nastaje i kad se telefon zaključa ili se otvori druga strana.
      void answer(started, today, question.think, send).finally(() => {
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
async function answer(started: Started, today: Day, think: boolean, send: (event: ChatEvent) => void) {
  const { chatId, questionId, turns } = started;
  const controller = new AbortController();
  runningAnswers.set(chatId, controller);
  let text = "";
  let isPartial = false;
  let problem = "Zaustavljeno pre odgovora.";
  try {
    send({ type: "start", chatId, questionId });
    try {
      for await (const part of streamAnswer(turns, today, think, controller.signal)) {
        if (part.type === "thinking") send({ type: "thinking" });
        else if (part.type === "cut") isPartial = true;
        else {
          text += part.text;
          send({ type: "text", text: part.text });
        }
      }
      if (!text.trim()) problem = "Rajka nije napisala odgovor. Pokušaj ponovo.";
    } catch (error) {
      isPartial = true;
      if (!controller.signal.aborted) problem = error instanceof RajkaError ? error.message : "Nešto nije u redu. Pokušaj ponovo.";
    }
    runningAnswers.delete(chatId);

    const answerId = await finishAnswer(chatId, questionId, text.trim(), isPartial);
    if (!answerId) {
      send({ type: "error", message: text.trim() ? "Ovaj chat više nije dostupan." : problem });
      return;
    }
    send({ type: "done", answerId, isPartial });
    if (started.title) return;
    const title = await suggestTitle([...turns, { role: "assistant" as const, content: text }].slice(0, 6)).catch(() => null);
    if (!title) return;
    await setFirstTitle(chatId, title);
    send({ type: "title" });
  } catch (error) {
    console.error("Rajka:", error);
    send({ type: "error", message: "Odgovor nije sačuvan. Pokušaj ponovo." });
  } finally {
    if (runningAnswers.get(chatId) === controller) runningAnswers.delete(chatId);
  }
}
