"use client";

import { Mic, MicOff, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isAndroidApp, Shell } from "../nativeApp";
import { RajkaFace } from "./RajkaFace";
import { createTalk, type Follow, type TalkControls, type TalkView } from "./conversation";
import styles from "./talk.module.css";

const DURATION = 420;
/** Mikrofon kreće tek kad se Rajka pojavi. */
const START_DELAY = 300;

type Props = {
  /** Sredina dugmeta iz koga se razgovor širi i u koje se vraća. */
  from: { x: number; y: number };
  ask: (question: string, follow: Follow) => void;
  stop: () => void;
  /** Šta Rajka radi dok ne priča. */
  thinking: string;
  onClose: () => void;
  /** Izmene iz poslednjeg odgovora, jer neke čekaju potvrdu. */
  children: React.ReactNode;
};

const isCalm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Razgovor glasom preko chata. Nije strana: širi se iz dugmeta, a pitanja i odgovori ostaju u chatu ispod. */
export function Talk({ from, ask, stop, thinking, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLAudioElement>(null);
  const talk = useRef<TalkControls>(null);
  const isClosing = useRef(false);
  const [view, setView] = useState<TalkView>({ state: "listening", caption: "", problem: "" });
  const rajka = useRef({ ask, stop });
  useEffect(() => {
    rajka.current = { ask, stop };
  });

  // Širenje iz dugmeta. `show`, a ne `showModal`, da se obaveštenja i dalje vide iznad.
  const grow = useCallback((isOpening: boolean) => {
    const { innerWidth, innerHeight } = window;
    const radius = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y));
    const circle = (size: number) => ({ clipPath: `circle(${size}px at ${from.x}px ${from.y}px)` });
    const steps = [circle(0), circle(radius)];
    return dialog.current!.animate(isOpening ? steps : steps.reverse(), {
      duration: isCalm() ? 0 : DURATION,
      easing: "cubic-bezier(0.3, 0, 0.1, 1)",
      fill: isOpening ? "none" : "forwards",
    });
  }, [from]);

  useLayoutEffect(() => {
    const element = dialog.current!;
    const page = document.querySelector("main")?.parentElement;
    element.show();
    if (page) page.inert = true;
    grow(true);
    return () => {
      if (page) page.inert = false;
      element.close();
    };
  }, [grow]);

  useEffect(() => {
    const controls = createTalk(player.current!, () => rajka.current, setView);
    talk.current = controls;
    const timer = setTimeout(controls.start, START_DELAY);
    return () => {
      clearTimeout(timer);
      controls.close();
    };
  }, []);

  const close = useCallback(() => {
    if (isClosing.current) return;
    isClosing.current = true;
    talk.current?.close();
    grow(false).onfinish = onClose;
  }, [grow, onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog:modal")) return;
      event.preventDefault(); // javlja `closeTop` da je „nazad“ iskorišćeno
      close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close]);

  // Ekran ostaje upaljen u aplikaciji i gde pregledač to ume, a u pozadini se ne sluša i ne priča.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let isOver = false;
    const keepAppAwake = (isOn: boolean) => {
      if (isAndroidApp()) Shell.keepAwake({ isOn }).catch(() => {});
    };
    const keepAwake = async () => {
      const next = await navigator.wakeLock?.request("screen").catch(() => null);
      if (isOver) void next?.release();
      else lock = next ?? null;
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void keepAwake();
      else talk.current?.pause();
    };
    void keepAwake();
    keepAppAwake(true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      isOver = true;
      void lock?.release();
      keepAppAwake(false);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const getLevel = useCallback(() => talk.current?.getLevel() ?? 0, []);
  const { state, caption, problem } = view;
  const title = state === "listening" ? "Slušam" : state === "thinking" ? thinking : state === "speaking" ? "Rajka" : problem ? "Prekid" : "Pauza";
  const hint =
    state === "listening"
      ? caption ? "Napravi pauzu, ili dodirni Rajku da odmah pošalješ" : "Pričaj slobodno"
      : state === "paused" ? "Dodirni Rajku da nastaviš" : "Dodirni Rajku da je prekineš";

  return createPortal(
    <dialog ref={dialog} className={styles.talk} aria-label="Razgovor sa Rajkom">
      <audio ref={player} hidden />
      <button type="button" className={styles.rajka} aria-label={hint} onClick={() => talk.current?.tap()}>
        <RajkaFace mood={state} getLevel={getLevel} />
      </button>
      <div className={styles.words}>
        <h2 role="status">{title}</h2>
        <p key={state} className={styles.caption} data-who={state === "speaking" ? "rajka" : undefined}>
          {problem || caption}
        </p>
        <p className={styles.hint}>{hint}</p>
        {state !== "thinking" && children}
      </div>
      <div className={styles.controls}>
        <button
          type="button"
          aria-pressed={state === "paused"}
          aria-label={state === "paused" ? "Uključi mikrofon" : "Pauza"}
          title={state === "paused" ? "Uključi mikrofon" : "Pauza"}
          onClick={() => (state === "paused" ? talk.current?.start() : talk.current?.pause())}
        >
          {state === "paused" ? <MicOff size={24} aria-hidden="true" /> : <Mic size={24} aria-hidden="true" />}
        </button>
        <button type="button" aria-label="Završi razgovor" title="Završi razgovor" onClick={close}>
          <X size={26} aria-hidden="true" />
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
