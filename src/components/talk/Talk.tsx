"use client";

import { ChevronDown, Mic, MicOff, X } from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref, type RefObject } from "react";
import { createPortal } from "react-dom";
import { GESTURE_START } from "../gestures";
import { useAwake } from "../useAwake";
import { RajkaFace } from "./RajkaFace";
import { createTalk, type Follow, type TalkControls, type TalkView } from "./conversation";
import styles from "./talk.module.css";

const DURATION = 420;
/** Mikrofon kreće tek kad se Rajka pojavi. */
const START_DELAY = 300;

/** Koliko traje spuštanje i podizanje. Isto piše i u stilu, uz `data-moving`. */
const MOVE = 380;
/** Spuštena Rajka je visoka ovoliki deo svog mesta iznad polja za pisanje. */
const DOCKED_SIZE = 0.8;
/** Spušta se posle ovolikog dela puta, ili posle kraćeg ali brzog pokreta (piksela u milisekundi). */
const DISTANCE = 0.25;
const SPEED = 0.5;

/** Pauza kad chat preuzme mikrofon ili zvuk, i poruka koju je Rajka napisala sama. */
export type TalkHandle = Pick<TalkControls, "pause" | "tell">;

type Props = {
  ref: Ref<TalkHandle>;
  /** Spuštena stoji iznad ovoga, a chat iza nje može da se koristi. */
  above: RefObject<HTMLElement | null>;
  isDocked: boolean;
  /** Mora da bude ista funkcija u svakom iscrtavanju. */
  onDock: (isDocked: boolean) => void;
  isBusy: boolean;
  /** Rade poslovi u pozadini. */
  isWaiting: boolean;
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

/**
 * Povlačenje nadole spušta Rajku iznad polja za pisanje, a nagore je vraća na ceo ekran. Ona prati prst preko `--down`, od 0 do 1.
 * `getFall` je put od jednog mesta do drugog.
 */
function useDockSwipe(dialog: RefObject<HTMLDialogElement | null>, words: RefObject<HTMLElement | null>, getFall: () => number, isDocked: boolean, onDock: (isDocked: boolean) => void) {
  useEffect(() => {
    const element = dialog.current!;
    const base = isDocked ? 1 : 0;
    let start: { x: number; y: number } | null = null;
    let isDragging = false;
    let down = base;
    let speed = 0;
    let last = { y: 0, time: 0 };

    const onStart = (event: TouchEvent) => {
      // Drugi prst prekida pokret.
      if (isDragging) return onEnd(event);
      start = null;
      // Duži tekst se prvo vraća na početak.
      const isScrolled = words.current?.contains(event.target as Node) && words.current.scrollTop > 0;
      if (event.touches.length !== 1 || isScrolled) return;
      const { clientX, clientY } = event.touches[0];
      start = { x: clientX, y: clientY };
      last = { y: clientY, time: event.timeStamp };
      speed = 0;
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const { clientX, clientY } = event.touches[0];
      const moved = clientY - start.y;
      if (!isDragging) {
        const aside = Math.abs(clientX - start.x);
        if (Math.max(Math.abs(moved), aside) < GESTURE_START) return;
        if (Math.abs(moved) <= aside || moved > 0 === isDocked || !event.cancelable) {
          start = null;
          return;
        }
        isDragging = true;
        element.dataset.dragging = "";
      }
      event.preventDefault(); // da se strana ne osveži povlačenjem
      speed = (clientY - last.y) / Math.max(1, event.timeStamp - last.time);
      last = { y: clientY, time: event.timeStamp };
      down = Math.min(1, Math.max(0, base + moved / Math.max(1, getFall())));
      element.style.setProperty("--down", down.toFixed(3));
    };
    const onEnd = (event: TouchEvent) => {
      start = null;
      if (!isDragging) return;
      isDragging = false;
      delete element.dataset.dragging;
      const side = isDocked ? -1 : 1;
      // Prst koji je pre puštanja zastao više nije brz.
      const isFast = speed * side > SPEED && event.timeStamp - last.time < 100;
      const isDone = event.type === "touchend" && (Math.abs(down - base) > DISTANCE || isFast);
      glide(element);
      element.style.setProperty("--down", String(isDone ? 1 - base : base));
      if (isDone) onDock(!isDocked);
    };
    element.addEventListener("touchstart", onStart, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", onEnd);
    element.addEventListener("touchcancel", onEnd);
    return () => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", onEnd);
      delete element.dataset.dragging;
    };
  }, [dialog, words, getFall, isDocked, onDock]);
}

const gliding = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
/** Prelaz je uključen samo dok se Rajka spušta ili diže. Kad se otvori tastatura, mora odmah da bude na svom mestu. */
function glide(element: HTMLElement) {
  clearTimeout(gliding.get(element));
  element.dataset.moving = "";
  gliding.set(element, setTimeout(() => delete element.dataset.moving, MOVE));
}

/** Razgovor glasom preko chata. Nije strana: širi se iz dugmeta, a pitanja i odgovori ostaju u chatu ispod. */
export function Talk({ ref, above, isDocked, onDock, isBusy, isWaiting, from, ask, stop, thinking, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const face = useRef<HTMLButtonElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const fall = useRef(1);
  const player = useRef<HTMLAudioElement>(null);
  const talk = useRef<TalkControls>(null);
  const isClosing = useRef(false);
  const [view, setView] = useState<TalkView>({ state: "listening", caption: "", problem: "" });
  const rajka = useRef({ ask, stop, isBusy, isWaiting });
  useEffect(() => {
    rajka.current = { ask, stop, isBusy, isWaiting };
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
    element.show();
    grow(true);
    return () => element.close();
  }, [grow]);

  // Dok je Rajka na celom ekranu, chat iza nje miruje.
  useLayoutEffect(() => {
    const page = document.querySelector("main")?.parentElement;
    if (!page || isDocked) return;
    page.inert = true;
    return () => {
      page.inert = false;
    };
  }, [isDocked]);

  const wasDocked = useRef(isDocked);
  useLayoutEffect(() => {
    if (wasDocked.current === isDocked) return;
    wasDocked.current = isDocked;
    glide(dialog.current!);
    dialog.current!.style.removeProperty("--down"); // dalje važi `data-docked`
  }, [isDocked]);

  // Put do mesta iznad polja za pisanje. Menja se kad polje poraste i kad se otvori tastatura.
  useLayoutEffect(() => {
    const element = dialog.current!;
    const bottom = above.current;
    if (!bottom) return;
    const measure = () => {
      element.style.setProperty("--above", `${window.innerHeight - bottom.getBoundingClientRect().top}px`);
      const [own, target] = [face.current!, place.current!];
      fall.current = target.offsetTop + target.offsetHeight / 2 - own.offsetTop - own.offsetHeight / 2;
      element.style.setProperty("--fall", `${fall.current}px`);
      element.style.setProperty("--small", String((target.offsetHeight * DOCKED_SIZE) / own.offsetHeight));
    };
    const observer = new ResizeObserver(measure);
    for (const watched of [element, face.current!, bottom, bottom.parentElement!]) observer.observe(watched);
    return () => observer.disconnect();
  }, [above]);
  const getFall = useCallback(() => fall.current, []);
  useDockSwipe(dialog, words, getFall, isDocked, onDock);

  useImperativeHandle(ref, () => ({ pause: () => talk.current?.pause(), tell: (text) => talk.current?.tell(text) }), []);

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
    const leaving = isDocked
      ? dialog.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: isCalm() ? 0 : DURATION / 2, fill: "forwards" })
      : grow(false);
    leaving.onfinish = onClose;
  }, [grow, isDocked, onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog:modal")) return;
      event.preventDefault(); // javlja `closeTop` da je „nazad“ iskorišćeno
      close();
    };
    // Na prozoru, a ne na dokumentu: dok je Rajka spuštena, prvo se zatvara otvoren meni u chatu.
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close]);

  useAwake(true);
  // U pozadini se ne sluša i ne priča.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") talk.current?.pause();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const getLevel = useCallback(() => talk.current?.getLevel() ?? 0, []);
  const { state, caption, problem } = view;
  const title = state === "listening" ? "Slušam" : state === "thinking" ? thinking : state === "speaking" ? "Rajka" : problem ? "Prekid" : "Pauza";
  const hint =
    state === "listening"
      ? caption ? "Napravi pauzu, ili dodirni Rajku da odmah pošalješ" : "Pričaj slobodno"
      : state === "paused" ? "Dodirni Rajku da nastaviš" : "Dodirni Rajku da je prekineš";
  const toggle = () => (state === "paused" ? talk.current?.start() : talk.current?.pause());
  const toggleName = state === "paused" ? "Uključi mikrofon" : "Pauza";

  return createPortal(
    <dialog ref={dialog} className={styles.talk} data-docked={isDocked || undefined} aria-label="Razgovor sa Rajkom">
      <audio ref={player} hidden />
      <div className={styles.scene} />
      <button
        ref={face}
        type="button"
        className={styles.rajka}
        aria-label={isDocked ? "Vrati Rajku na ceo ekran" : hint}
        onClick={() => (isDocked ? onDock(false) : talk.current?.tap())}
      >
        <RajkaFace mood={state} getLevel={getLevel} />
      </button>
      <div ref={words} className={styles.words}>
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
          aria-label={toggleName}
          title={toggleName}
          onClick={toggle}
        >
          {state === "paused" ? <MicOff size={24} aria-hidden="true" /> : <Mic size={24} aria-hidden="true" />}
        </button>
        <button type="button" aria-label="Završi razgovor" title="Završi razgovor" onClick={close}>
          <X size={26} aria-hidden="true" />
        </button>
      </div>
      <button type="button" className={styles.grip} aria-label="Spusti Rajku i vidi chat" title="Spusti Rajku i vidi chat" onClick={() => onDock(true)}>
        <ChevronDown size={26} aria-hidden="true" />
      </button>
      {/* Mesto iznad polja za pisanje, sa dugmadima levo i desno od spuštene Rajke. */}
      <div ref={place} className={styles.dock}>
        <button type="button" aria-pressed={state === "paused"} aria-label={toggleName} title={toggleName} onClick={toggle}>
          {state === "paused" ? <MicOff size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
        </button>
        <p role="status" data-problem={problem || undefined}>{problem || title}</p>
        <button type="button" aria-label="Završi razgovor" title="Završi razgovor" onClick={close}>
          <X size={22} aria-hidden="true" />
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
