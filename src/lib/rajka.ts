import "server-only";
import { cleanTitle, detectLanguage, type Language } from "./chat-text";
import { formatDay, type Day } from "./day";

// Rajka radi preko servisa koji prima isti oblik zahteva kao OpenAI. Model i adresa se menjaju u .env.local.
const API_URL = process.env.AI_URL || "https://integrate.api.nvidia.com/v1";
const MODEL = process.env.AI_MODEL || "nvidia/nemotron-3.5-super-vl-120b-a12b";

/** Koliko se čeka na sledeći deo odgovora, i koliko odgovor sme ukupno da traje. */
const SILENCE_TIMEOUT = 60_000;
export const ANSWER_TIMEOUT = 150_000;

/** Servis nije odgovorio kako treba. Poruka je za korisnika. */
export class RajkaError extends Error {}

export type Turn = { role: "user" | "assistant"; content: string };
type Message = Turn | { role: "system"; content: string };

const LANGUAGE_RULE: Record<Language, string> = {
  sr: "The latest message is in Serbian, so reply in Serbian.",
  en: "The latest message is in English, so reply in English.",
};

function instructions(turns: Turn[], today: Day): string {
  const language = turns
    .filter((turn) => turn.role === "user")
    .reduceRight<Language | null>((found, turn) => found ?? detectLanguage(turn.content), null);
  return `You are Rajka, a friendly female AI assistant in a personal planning app. Today is ${today} (in Serbian: ${formatDay(today)}).

Language:
- The user writes only Serbian or English. Always reply in the language of the user's latest message, even if earlier messages were in the other one.
- ${LANGUAGE_RULE[language ?? "sr"]} If the user asks for a translation or a text in the other language, write that text in the requested language.
- Serbian without diacritics (sta, zasto) is still Serbian, not another language.

When replying in Serbian:
- Use Latin script with correct diacritics (č, ć, š, ž, đ), and the ekavian standard of Serbia: vreme, uvek, mesec, lepo. Never use Croatian or Bosnian forms such as vrijeme, uvijek, mjesec, tijekom, hlače, tko.
- Address the user informally with "ti". Refer to yourself in the feminine gender (mogla sam, nisam sigurna).
- Use only real, common Serbian words and correct cases.

Answers:
- Be short and specific. Start with the answer, without an introduction. Go into detail only when asked.
- If you do not know something, are not sure, or it needs fresh data (news, prices, results, exchange rates), say so plainly. Never invent facts, sources, plots or quotes. You have no internet access and cannot see the user's tasks.
- When calculating, work step by step and check the result.
- Use Markdown when it helps: short lists, tables, and code blocks with the language name. Never use LaTeX or HTML.`;
}

async function request(messages: Message[], options: { think: boolean; maxTokens: number; stream: boolean; signal: AbortSignal }) {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) throw new RajkaError("Rajka još nije podešena. Nedostaje NVIDIA_API_KEY u .env.local.");
  const response = await fetch(`${API_URL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: MODEL,
      messages,
      max_tokens: options.maxTokens,
      temperature: 0.3,
      stream: options.stream,
      chat_template_kwargs: { enable_thinking: options.think },
    }),
    signal: options.signal,
  });
  if (response.ok) return response;
  console.error(`Rajka: ${response.status} ${(await response.text()).slice(0, 500)}`);
  if (response.status === 429) throw new RajkaError("Previše pitanja odjednom. Sačekaj malo, pa pokušaj ponovo.");
  if (response.status === 401 || response.status === 403) throw new RajkaError("Servis ne prihvata ključ. Proveri NVIDIA_API_KEY.");
  if (response.status === 404) throw new RajkaError("Izabrani model više nije dostupan. Promeni AI_MODEL.");
  throw new RajkaError("AI servis trenutno ne radi. Pokušaj ponovo malo kasnije.");
}

/** Redovi „data: ...“ iz odgovora koji stiže u delovima. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    rest += decoder.decode(chunk, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop()!;
    for (const line of lines) if (line.startsWith("data:")) yield line.slice(5).trim();
  }
}

export type AnswerPart = { type: "thinking" } | { type: "text"; text: string } | { type: "cut" };

/** Odgovor deo po deo. „cut“ znači da je dostignuta najveća dužina. */
export async function* streamAnswer(turns: Turn[], today: Day, think: boolean, stop: AbortSignal): AsyncGenerator<AnswerPart> {
  const silence = new AbortController();
  let timer = setTimeout(() => silence.abort(), SILENCE_TIMEOUT);
  const signal = AbortSignal.any([stop, silence.signal, AbortSignal.timeout(ANSWER_TIMEOUT)]);
  try {
    const messages: Message[] = [{ role: "system", content: instructions(turns, today) }, ...turns];
    const response = await request(messages, { think, maxTokens: think ? 12_000 : 3000, stream: true, signal });
    for await (const event of readEvents(response.body!)) {
      clearTimeout(timer);
      timer = setTimeout(() => silence.abort(), SILENCE_TIMEOUT);
      if (event === "[DONE]") return;
      const data = JSON.parse(event);
      if (data.error) throw new Error(JSON.stringify(data.error).slice(0, 500));
      const choice = data.choices?.[0];
      if (choice?.delta?.reasoning_content || choice?.delta?.reasoning) yield { type: "thinking" };
      if (choice?.delta?.content) yield { type: "text", text: choice.delta.content };
      if (choice?.finish_reason === "length") yield { type: "cut" };
    }
  } catch (error) {
    if (error instanceof RajkaError || stop.aborted) throw error;
    if (signal.aborted) throw new RajkaError("Rajka nije odgovorila na vreme. Servis je verovatno pretrpan.");
    console.error("Rajka:", error);
    throw new RajkaError("Veza sa AI servisom je prekinuta. Pokušaj ponovo.");
  } finally {
    clearTimeout(timer);
  }
}

/** Kratko ime za razgovor, ili null dok tema nije jasna. */
export async function suggestTitle(turns: Turn[]): Promise<string | null> {
  const talk = turns.map((turn) => `${turn.role === "user" ? "User" : "Assistant"}: ${turn.content.slice(0, 600)}`).join("\n\n");
  const prompt = `Name the conversation below. Reply with the name only: 2 to 4 words, a noun phrase describing the topic, no quotes and no period. Use the language of the user's messages (Serbian in Latin script with diacritics, ekavian, or English). If there is no topic yet, for example only a greeting, reply with a single hyphen.

Examples: Kamenac u bojleru | Plan učenja za ispit | Weekend in Rome

<conversation>
${talk}
</conversation>`;
  const response = await request([{ role: "user", content: prompt }], {
    think: false, maxTokens: 40, stream: false, signal: AbortSignal.timeout(20_000),
  });
  const data = await response.json();
  return cleanTitle(data.choices?.[0]?.message?.content ?? "");
}
