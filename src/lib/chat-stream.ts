import type { AgentTask } from "./agent-state";

/** Šta server šalje dok Rajka odgovara, svaki događaj u svom redu. */
export type ChatEvent =
  | { type: "start"; chatId: string; questionId: string }
  | { type: "thinking" }
  | { type: "searching" }
  /** Gleda obaveze i navike. */
  | { type: "looking" }
  /** Gleda ostale kanale i chatove. */
  | { type: "recalling" }
  /** Gleda ili menja nešto u ASI Docs-u. */
  | { type: "docs" }
  /** Menja obaveze i navike. */
  | { type: "changing" }
  /** Zadaje posao u pozadini. */
  | { type: "delegating" }
  | { type: "text"; text: string }
  /** Agent je završio korak. Stiže ceo pregled posla. */
  | { type: "task"; task: AgentTask }
  /** Agent čeka korisnika ili je zaustavljen, pa odgovora još nema. */
  | { type: "paused" }
  | { type: "done"; answerId: string; isPartial: boolean }
  /** AI je dao ime chatu ili sažeo stariji deo. Stiže posle „done“. */
  | { type: "title" }
  | { type: "summary" }
  /** Rajka je nešto zapamtila. I ovo stiže posle „done“. */
  | { type: "memory" }
  | { type: "error"; message: string };

/** Događaji redom kojim stižu, grupisani po primljenom delu. */
export async function* readChatEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent[]> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      rest += decoder.decode(value, { stream: true });
      const lines = rest.split("\n");
      rest = lines.pop()!;
      if (lines.length > 0) yield lines.map((line) => JSON.parse(line) as ChatEvent);
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}
