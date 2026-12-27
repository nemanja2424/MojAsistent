import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeSpoken } from "@/lib/dictation-text";
import { toLatin } from "@/lib/latin";
import { useApp } from "../AppProvider";
import { isAndroidApp } from "../nativeApp";
import { describeEnd, findObstacle, listen, type Listening } from "../speechInput";

/** Koliko se posle zaustavljanja čeka ostatak teksta. */
const STOP_LIMIT = 3000;
/** Posle toliko tišine se gasi i više se ne pali samo. */
const SILENCE_LIMIT = 60_000;
/** Kad telefon ili pregledač odmah javi tišinu, malo se sačeka pre novog slušanja. */
const TOO_SHORT = 1000;
const RESTART_DELAY = 400;

type Session = {
  /** Šta je u polju stajalo pre i posle kursora. */
  before: string;
  after: string;
  /** Gotove rečenice, i ona koja još traje. */
  done: string;
  current: string;
  /** null dok se čeka novo slušanje. */
  listening: Listening | null;
  isStopping: boolean;
};

const spokenIn = ({ done, current }: Session) => `${done} ${current}`;

/** Govor ide u polje dok traje, na mesto kursora. Prepoznavanje staje na svakoj pauzi, pa se sluša dalje dok ne prođe ceo minut tišine. */
export function useDictation({ field, text, onText, onStart }: {
  field: React.RefObject<HTMLTextAreaElement | null>;
  text: string;
  onText: (text: string) => void;
  onStart: () => void;
}) {
  const { showToast } = useApp();
  const [state, setState] = useState<"off" | "on" | "stopping">("off");
  const session = useRef<Session | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const silence = useRef<ReturnType<typeof setTimeout>>(undefined);
  const write = useRef(onText);
  useEffect(() => {
    write.current = onText;
  });

  const finish = useCallback(() => {
    clearTimeout(timer.current);
    clearTimeout(silence.current);
    session.current = null;
    setState("off");
  }, []);

  /** Gasi odmah. Ono što je već u polju ostaje. */
  const cancel = useCallback(() => {
    const listening = session.current?.listening;
    if (!session.current) return;
    finish();
    listening?.cancel();
  }, [finish]);

  const stop = useCallback(() => {
    const own = session.current;
    if (!own) return;
    if (own.isStopping || !own.listening) return cancel();
    own.isStopping = true;
    setState("stopping");
    clearTimeout(silence.current);
    timer.current = setTimeout(cancel, STOP_LIMIT);
    own.listening.stop();
  }, [cancel]);

  const waitForSpeech = () => {
    clearTimeout(silence.current);
    silence.current = setTimeout(stop, SILENCE_LIMIT);
  };

  const hear = (own: Session) => {
    own.current = "";
    own.listening = listen({
      onText: (heard) => {
        if (session.current !== own) return;
        own.current = toLatin(heard);
        if (!own.isStopping) waitForSpeech();
        write.current(placeSpoken(own.before, spokenIn(own), own.after).text);
      },
      onEnd: (reason, duration) => {
        if (session.current !== own) return;
        own.listening = null;
        own.done = spokenIn(own).trim();
        own.current = "";
        const isPause = reason === null || reason === "silence";
        if (isPause && !own.isStopping) {
          if (duration >= TOO_SHORT) return hear(own);
          timer.current = setTimeout(() => hear(own), RESTART_DELAY);
          return;
        }
        finish();
        if (isPause || own.isStopping || reason === "stopped") return;
        showToast({ message: describeEnd(reason) });
      },
    }, SILENCE_LIMIT);
  };

  const start = () => {
    const obstacle = findObstacle();
    if (obstacle) return showToast({ message: obstacle });
    // Kursor važi samo dok se u polju piše. Inače se dodaje na kraj.
    const element = field.current;
    const isWriting = element !== null && document.activeElement === element;
    const own: Session = {
      before: isWriting ? text.slice(0, element.selectionStart) : text,
      after: isWriting ? text.slice(element.selectionEnd) : "",
      done: "", current: "", listening: null, isStopping: false,
    };
    onStart();
    session.current = own;
    setState("on");
    waitForSpeech();
    hear(own);
  };

  // Kursor i vidljiv deo polja prate govor.
  useLayoutEffect(() => {
    const own = session.current;
    const element = field.current;
    if (!own || !element || !spokenIn(own).trim()) return;
    const { caret } = placeSpoken(own.before, spokenIn(own), own.after);
    element.setSelectionRange(caret, caret);
    if (!own.after) element.scrollTo(0, element.scrollHeight);
  }, [text, field]);

  const isOn = state !== "off";
  useEffect(() => {
    if (!isOn) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); // javlja `closeTop` da je „nazad“ iskorišćeno
      stop();
    };
    const onVisible = () => {
      // Na telefonu to radi Android deo, jer tamo i prozor za dozvolu sklanja aplikaciju.
      if (document.visibilityState === "hidden" && !isAndroidApp()) cancel();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isOn, stop, cancel]);

  useEffect(() => cancel, [cancel]);

  return { isOn, isStopping: state === "stopping", toggle: isOn ? stop : start, cancel };
}
