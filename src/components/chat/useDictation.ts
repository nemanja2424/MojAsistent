import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeSpoken } from "@/lib/dictation-text";
import { toLatin } from "@/lib/latin";
import { useApp } from "../AppProvider";
import { isAndroidApp } from "../nativeApp";
import { useAwake } from "../useAwake";
import { describeEnd, findObstacle, listen, type Listening } from "../speechInput";

/** Koliko se posle zaustavljanja čeka ostatak teksta. */
const STOP_LIMIT = 3000;
/** Koliko tišine jedno slušanje trpi, gde telefon to ume. Posle toga samo počinje novo. */
const SILENCE = 60_000;
/** Kad telefon ili pregledač odmah javi tišinu, malo se sačeka pre novog slušanja. */
const TOO_SHORT = 1000;
const RESTART_DELAY = 400;
/** Posle prekida veze. Kraće je od UNMUTE_DELAY u DictationPlugin.java, da se ne čuje signal. */
const RETRY_DELAY = 1200;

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
  /** Prepoznavanje je bar jednom radilo, pa je greška verovatno prolazna. */
  hasWorked: boolean;
  /** Za ovaj prekid je već javljeno. */
  isWarned: boolean;
};

const spokenIn = ({ done, current }: Session) => `${done} ${current}`;

/** Govor ide u polje dok traje, na mesto kursora. Prepoznavanje staje na svakoj pauzi, pa se odmah sluša dalje. Ne gasi se samo, koliko god tišina trajala. */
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
  const write = useRef(onText);
  useEffect(() => {
    write.current = onText;
  });

  const finish = useCallback(() => {
    clearTimeout(timer.current);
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
    timer.current = setTimeout(cancel, STOP_LIMIT);
    own.listening.stop();
  }, [cancel]);

  const hear = (own: Session) => {
    own.current = "";
    own.listening = listen({
      onText: (heard) => {
        if (session.current !== own) return;
        own.current = toLatin(heard);
        own.hasWorked = true;
        own.isWarned = false;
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
        // Kratak prekid veze ne gasi mikrofon.
        if (own.hasWorked && !own.isStopping && (reason === "network" || reason === "failed")) {
          if (!own.isWarned) showToast({ message: "Prepoznavanje govora se prekinulo. Mikrofon ostaje uključen i pokušava ponovo." });
          own.isWarned = true;
          timer.current = setTimeout(() => hear(own), RETRY_DELAY);
          return;
        }
        finish();
        if (isPause || own.isStopping || reason === "stopped") return;
        showToast({ message: describeEnd(reason) });
      },
    }, SILENCE);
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
      done: "", current: "", listening: null, isStopping: false, hasWorked: false, isWarned: false,
    };
    onStart();
    session.current = own;
    setState("on");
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
  useAwake(isOn);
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
