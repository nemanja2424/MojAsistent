import { detectLanguage } from "@/lib/chat-text";
import { placeSpoken } from "@/lib/dictation-text";
import { toLatin } from "@/lib/latin";
import { findSpokenEnd, readAnswer, type SpeechPart } from "@/lib/speech";
import { describeEnd, listen, type Listening } from "../speechInput";
import { describeVoiceError, fetchVoice, LEVEL_STEP, measureVoice, playVoice, savedSpeed } from "../voice";

/** Koliko tišine mikrofon trpi pre nego što se sam ugasi. */
const PATIENCE = 20_000;
/** Pauza pre ponovnog slušanja, da mikrofon ne uhvati kraj Rajkinog glasa. */
const LISTEN_DELAY = 250;
/** Koliko se posle dodira čeka ostatak rečenice. */
const FINISH_LIMIT = 3000;
/** Koliko novo pitanje čeka da se zaustavi prethodni odgovor. */
const STOP_LIMIT = 5000;

export type TalkState = "listening" | "thinking" | "speaking" | "paused";
/** `caption` je ono što se upravo izgovara, sa bilo koje strane. */
export type TalkView = { state: TalkState; caption: string; problem: string };

/** Prati odgovor dok stiže. `onEnd` stiže tačno jednom, sa porukom ako odgovora nema. */
export type Follow = { onText: (answer: string) => void; onEnd: (problem: string | null) => void };
type Rajka = {
  ask: (question: string, follow: Follow) => void;
  /** Zaustavlja odgovor koji se još piše. */
  stop: () => void;
  /** Da li Rajka upravo odgovara na nešto iz ovog chata, pa i na upisano pitanje. */
  isBusy: boolean;
  /** Rade poslovi u pozadini, pa će se uskoro sama javiti. */
  isWaiting: boolean;
};

/** Odgovor koji još stiže, i čekanje na njegov nastavak. */
function createAnswer(signal: AbortSignal) {
  let wake = () => {};
  signal.addEventListener("abort", () => wake());
  const answer = {
    text: "",
    isDone: false,
    write(text: string) {
      answer.text = text;
      wake();
    },
    finish() {
      answer.isDone = true;
      wake();
    },
    more: () => new Promise<void>((resolve) => (wake = resolve)),
  };
  return answer;
}

/**
 * Razgovor glasom: sluša do pauze, pita Rajku, čita odgovor rečenicu po rečenicu dok stiže, pa sluša ponovo.
 * Kad sama ima šta da kaže, npr. posle posla u pozadini, sačeka da sagovornik završi, pa kaže i sluša dalje.
 * Dok ona priča mikrofon je ugašen, jer bi čula samu sebe. `getRajka` uvek vraća najnovije funkcije chata.
 */
export function createTalk(player: HTMLAudioElement, getRajka: () => Rajka, show: (view: TalkView) => void) {
  /** Svaka promena stanja je nov potez, pa ono što stigne iz ranijeg ne važi. */
  let turn = 0;
  let state: TalkState = "paused";
  let listening: Listening | null = null;
  let finishListening = () => {};
  let speaking: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isAnswering = false;
  let answered: Promise<void> = Promise.resolve();
  let levels: number[] = [];
  /** Šta je do sada rečeno u ovom slušanju. */
  let heard = "";
  /** Pauza zbog tišine. Iz nje se Rajka sama javlja, a iz one koju je izabrao korisnik ne. */
  let isDozing = false;
  /** Poruke koje je Rajka napisala sama, a još ih nije rekla. */
  let news: string[] = [];

  const change = (next: TalkState, caption = "", problem = "") => {
    state = next;
    show({ state, caption, problem });
  };

  const halt = () => {
    clearTimeout(timer);
    const [ears, voice] = [listening, speaking];
    listening = speaking = null;
    levels = [];
    heard = "";
    isDozing = false;
    turn += 1;
    ears?.cancel();
    voice?.abort();
    player.pause();
    return turn;
  };

  const pause = (problem = "") => {
    halt();
    news = [];
    change("paused", "", problem);
  };
  const doze = () => {
    pause();
    isDozing = true;
  };

  const hear = () => {
    const mine = halt();
    if (isAnswering) getRajka().stop();
    const until = Date.now() + PATIENCE;
    let isFinishing = false;
    const end = () => (heard ? void answer(heard) : pause());
    finishListening = () => {
      if (isFinishing) return end();
      isFinishing = true;
      timer = setTimeout(end, FINISH_LIMIT);
      if (listening) listening.stop();
      else end();
    };
    const start = () => {
      listening = listen({
        onText: (text) => {
          if (mine !== turn) return;
          heard = placeSpoken("", toLatin(text), "").text;
          change("listening", heard);
        },
        onEnd: (reason) => {
          if (mine !== turn) return;
          listening = null;
          if (reason === "stopped" && !isFinishing) return pause();
          if (heard || isFinishing) return end();
          if (reason !== null && reason !== "silence") return pause(describeEnd(reason));
          // Dok posao traje sluša i dalje, da razgovor ne stane pre nego što se Rajka javi.
          if (Date.now() > until && !getRajka().isWaiting) return doze();
          timer = setTimeout(start, LISTEN_DELAY);
        },
      });
    };
    change("listening");
    timer = setTimeout(start, LISTEN_DELAY);
  };

  /** Čita odgovor kako stiže. Sledeći deo se sprema dok se ovaj čuje. */
  const read = async (answer: ReturnType<typeof createAnswer>, signal: AbortSignal) => {
    const rate = savedSpeed();
    const ready: SpeechPart[] = [];
    let from = 0;
    const load = async (): Promise<{ part: SpeechPart; voice: Blob } | null> => {
      while (!signal.aborted) {
        const part = ready.shift();
        if (part) {
          const voice = await fetchVoice(part, signal);
          if (voice) return { part, voice };
          continue;
        }
        const end = findSpokenEnd(answer.text, from, answer.isDone);
        if (end > from) {
          ready.push(...readAnswer(answer.text.slice(from, end), detectLanguage(answer.text) === "en"));
          from = end;
        } else if (answer.isDone) return null;
        else await answer.more();
      }
      return null;
    };
    let next = load();
    while (true) {
      const current = await next;
      if (!current || signal.aborted) return;
      next = load();
      next.catch(() => {}); // greška se obrađuje kad deo dođe na red
      levels = [];
      // Bez merenja usta samo miruju, a glas se čuje.
      void measureVoice(current.voice).then((measured) => {
        if (!signal.aborted) levels = measured;
      }, () => {});
      change("speaking", current.part.text);
      await playVoice(player, current.voice, rate, signal);
    }
  };

  /** Čita do kraja, pa kaže ono što je u međuvremenu stiglo, ili sluša. */
  const speak = async (text: ReturnType<typeof createAnswer>, signal: AbortSignal) => {
    const mine = turn;
    try {
      await read(text, signal);
      if (mine === turn) proceed();
    } catch (error) {
      if (mine === turn) pause(describeVoiceError(error));
    }
  };

  const proceed = () => {
    const text = news.shift();
    if (text === undefined) return hear();
    halt();
    const controller = new AbortController();
    speaking = controller;
    const whole = createAnswer(controller.signal);
    whole.write(text);
    whole.finish();
    change("thinking");
    void speak(whole, controller.signal);
  };

  const answer = async (question: string) => {
    const mine = halt();
    change("thinking", question);
    await Promise.race([answered, new Promise((resolve) => setTimeout(resolve, STOP_LIMIT))]);
    if (mine !== turn) return;
    const controller = new AbortController();
    speaking = controller;
    const arriving = createAnswer(controller.signal);
    let settle = () => {};
    answered = new Promise<void>((resolve) => (settle = resolve));
    isAnswering = true;
    getRajka().ask(question, {
      onText: arriving.write,
      onEnd: (problem) => {
        isAnswering = false;
        settle();
        if (problem && mine === turn) return pause(problem);
        arriving.finish();
      },
    });
    await speak(arriving, controller.signal);
  };

  /** Posle pauze je u chatu možda upisano novo pitanje, a server ne prima dva odjednom. */
  const resume = () => {
    if (!isAnswering && getRajka().isBusy) getRajka().stop();
    hear();
  };

  return {
    start: resume,
    /** Dodir na Rajku: kaže da je rečenica gotova, prekida je, ili nastavlja razgovor. */
    tap: () => (state === "listening" ? finishListening() : state === "paused" ? resume() : hear()),
    pause: () => pause(),
    /** Rajka se javila sama. Posle pauze koju je izabrao korisnik poruka ostaje samo u chatu. */
    tell: (text: string) => {
      if (state === "paused" && !isDozing) return;
      news.push(text);
      if (state === "paused" || (state === "listening" && !heard)) proceed();
    },
    close: halt,
    /** Jačina Rajkinog glasa u ovom trenutku, od 0 do 1. */
    getLevel: () => (state === "speaking" && !player.paused ? (levels[Math.floor(player.currentTime / LEVEL_STEP)] ?? 0) : 0),
  };
}
export type TalkControls = ReturnType<typeof createTalk>;
