import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeSpoken } from "@/lib/dictation-text";
import { toLatin } from "@/lib/latin";
import { useApp } from "../AppProvider";
import { isAndroidApp } from "../nativeApp";
import { findObstacle, listen, type EndReason, type Listening } from "../speechInput";

/** Koliko se posle zaustavljanja čeka ostatak teksta. */
const STOP_LIMIT = 3000;
/** Android ume da javi tišinu čim ponovo počne da sluša, pa se tako kratko slušanje ne računa. */
const TOO_SHORT = 1500;
const MAX_TOO_SHORT = 3;

type Session = {
  /** Šta je u polju stajalo pre i posle kursora. */
  before: string;
  after: string;
  /** Gotove rečenice, i ona koja još traje. */
  done: string;
  current: string;
  listening: Listening | null;
  /** Koliko puta zaredom je tišina javljena prerano. */
  tooShort: number;
  isStopping: boolean;
};

const spokenIn = ({ done, current }: Session) => `${done} ${current}`;

const describe = (reason: EndReason): string => {
  switch (reason) {
    case "silence": return "Ništa se nije čulo. Dodirni mikrofon i pokušaj ponovo.";
    case "permission": return isAndroidApp()
      ? "Mikrofon nije dozvoljen. Uključi ga u podešavanjima telefona: Aplikacije > MojAsistent > Dozvole."
      : "Mikrofon nije dozvoljen. Uključi ga za ovaj sajt, levo od adrese.";
    case "network": return isAndroidApp()
      ? "Diktiranje traži internet. Proveri vezu, pa pokušaj ponovo."
      : "Prepoznavanje govora se ne javlja. Proveri vezu, ili probaj u Chrome-u.";
    case "language": return "Ovaj uređaj ne prepoznaje srpski govor.";
    case "unavailable": return isAndroidApp() ? "Diktiranje traži aplikaciju Google na telefonu." : "Mikrofon nije pronađen.";
    default: return "Diktiranje je prekinuto. Pokušaj ponovo.";
  }
};

/** Govor ide u polje dok traje, na mesto kursora. Posle kratke pauze se sluša dalje, a posle duže tišine se samo gasi. */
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

  const hear = (own: Session) => {
    own.current = "";
    own.listening = listen({
      onText: (heard) => {
        if (session.current !== own) return;
        own.current = toLatin(heard);
        write.current(placeSpoken(own.before, spokenIn(own), own.after).text);
      },
      onEnd: (reason, duration) => {
        if (session.current !== own) return;
        const hasHeard = own.current !== "";
        own.done = spokenIn(own).trim();
        own.current = "";
        const isPause = reason === null || reason === "silence";
        const isTooShort = !hasHeard && duration < TOO_SHORT;
        own.tooShort = isTooShort ? own.tooShort + 1 : 0;
        if (isPause && !own.isStopping && (hasHeard || (isTooShort && own.tooShort <= MAX_TOO_SHORT))) return hear(own);
        finish();
        // Tišina posle izgovorenog je uobičajen kraj.
        if (own.isStopping || reason === null || reason === "stopped" || (reason === "silence" && own.done)) return;
        showToast({ message: describe(reason) });
      },
    });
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
      done: "", current: "", listening: null, tooShort: 0, isStopping: false,
    };
    onStart();
    session.current = own;
    setState("on");
    hear(own);
  };

  const stop = useCallback(() => {
    const own = session.current;
    if (!own) return;
    if (own.isStopping) return cancel();
    own.isStopping = true;
    setState("stopping");
    timer.current = setTimeout(cancel, STOP_LIMIT);
    own.listening?.stop();
  }, [cancel]);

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
