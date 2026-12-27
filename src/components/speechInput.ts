import { Capacitor, registerPlugin } from "@capacitor/core";
import { isAndroidApp } from "./nativeApp";

/** Zašto je slušanje stalo. null: rečenica je prepoznata do kraja. */
export type EndReason = "silence" | "stopped" | "permission" | "network" | "language" | "unavailable" | "failed" | null;

type Handlers = {
  /** Ceo tekst od početka ovog slušanja. Dok se govori, menja se i ono što je već stiglo. */
  onText: (text: string) => void;
  /** Tačno jednom. `duration` je koliko je trajalo, u milisekundama. */
  onEnd: (reason: EndReason, duration: number) => void;
};
type Source = { onText: (text: string) => void; onEnd: (reason: EndReason) => void };
export type Listening = {
  /** Prestaje da sluša, a ono što je već rečeno još stigne. */
  stop: () => void;
  cancel: () => void;
};

const LANGUAGE = "sr-RS";

/** Android deo je u DictationPlugin.java. Starija instalirana aplikacija ga nema. */
type DictationEvent = { type: "text"; text: string } | { type: "end"; reason: EndReason };
const Dictation = registerPlugin<{
  listen(options: { language: string; silence: number }, onEvent: (event: DictationEvent | null) => void): Promise<string>;
  stop(): Promise<void>;
  cancel(): Promise<void>;
}>("Dictation");

/** TypeScript nema ovaj deo pregledača. Postoji u Chrome-u i Edge-u, i samo preko https-a ili na localhost-u. */
type BrowserRecognition = {
  lang: string;
  interimResults: boolean;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
  abort(): void;
};
const findBrowserRecognition = () =>
  (window as { webkitSpeechRecognition?: new () => BrowserRecognition }).webkitSpeechRecognition;

/** Zašto diktiranje ovde ne može ni da počne, ili null kad može. */
export function findObstacle(): string | null {
  if (isAndroidApp()) return Capacitor.isPluginAvailable("Dictation") ? null : "Za diktiranje instaliraj novu verziju aplikacije.";
  if (!findBrowserRecognition()) return "Ovaj pregledač ne podržava diktiranje. Otvori aplikaciju u Chrome-u ili Edge-u.";
  return window.isSecureContext ? null : "Diktiranje radi samo preko https adrese.";
}

export function describeEnd(reason: EndReason): string {
  switch (reason) {
    case "silence": return "Ništa se nije čulo. Dodirni mikrofon i pokušaj ponovo.";
    case "permission": return isAndroidApp()
      ? "Mikrofon nije dozvoljen. Uključi ga u podešavanjima telefona: Aplikacije > MojAsistent > Dozvole."
      : "Mikrofon nije dozvoljen. Uključi ga za ovaj sajt, levo od adrese.";
    case "network": return isAndroidApp()
      ? "Prepoznavanje govora traži internet. Proveri vezu, pa pokušaj ponovo."
      : "Prepoznavanje govora se ne javlja. Proveri vezu, ili probaj u Chrome-u.";
    case "language": return "Ovaj uređaj ne prepoznaje srpski govor.";
    case "unavailable": return isAndroidApp() ? "Prepoznavanje govora traži aplikaciju Google na telefonu." : "Mikrofon nije pronađen.";
    default: return "Slušanje je prekinuto. Pokušaj ponovo.";
  }
}

/** `silence`: koliko tišine sme da prođe, u milisekundama, gde telefon to ume. Bez toga se staje posle prve pauze. */
export function listen({ onText, onEnd }: Handlers, silence = 0): Listening {
  const startedAt = Date.now();
  const source: Source = { onText, onEnd: (reason) => onEnd(reason, Date.now() - startedAt) };
  return isAndroidApp() ? listenOnAndroid(source, silence) : listenInBrowser(source);
}

function listenOnAndroid({ onText, onEnd }: Source, silence: number): Listening {
  Dictation.listen({ language: LANGUAGE, silence }, (event) => {
    if (event?.type === "text") onText(event.text);
    else onEnd(event ? event.reason : "failed");
  }).catch(() => onEnd("failed"));
  return { stop: () => void Dictation.stop(), cancel: () => void Dictation.cancel() };
}

const REASONS: Record<string, EndReason> = {
  "no-speech": "silence",
  aborted: "stopped",
  "not-allowed": "permission",
  "service-not-allowed": "permission",
  "audio-capture": "unavailable",
  network: "network",
  "language-not-supported": "language",
};

function listenInBrowser({ onText, onEnd }: Source): Listening {
  const recognition = new (findBrowserRecognition()!)();
  let hasText = false;
  let error: string | null = null;
  recognition.lang = LANGUAGE;
  recognition.interimResults = true;
  recognition.onresult = ({ results }) => {
    const text = [...results].map((result) => result[0].transcript).join(" ").trim();
    if (!text) return;
    hasText = true;
    onText(text);
  };
  recognition.onerror = (event) => {
    error = event.error;
  };
  // Stiže uvek, i posle greške.
  recognition.onend = () => onEnd(error !== null ? (REASONS[error] ?? "failed") : hasText ? null : "silence");
  recognition.start();
  return { stop: () => recognition.stop(), cancel: () => recognition.abort() };
}
