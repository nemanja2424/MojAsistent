import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { EDGE_SWIPE, GESTURE_START, isFreeForSwipe } from "./gestures";

/** Umesto adrese: korak kroz istoriju, na stranu sa koje je otvorena ova, ili na onu sa koje se vratilo. */
export const BACK = "nazad";
export const FORWARD = "napred";
/** Ako se posle ovoliko ne otvori strana iz istorije, ova se vraća na mesto. */
const STEP_TIMEOUT = 1500;

/** Strana se menja posle ovolikog dela širine ekrana, ili posle kraćeg ali brzog pokreta (piksela u milisekundi). */
const DISTANCE = 0.25;
const SPEED = 0.5;
const DURATION = 180;
/** Prozor, meni ili grupni izbor na ekranu: pokret tada ne sme da odvede sa strane. */
const BUSY = "dialog[open], nav[data-open], [data-bulk-bar]";

/** Pomera se svaki deo strane, a ne cela: u pomerenoj strani traka na dnu ne bi ostala na mestu. */
const getParts = () => [...document.querySelectorAll<HTMLElement>("main > :not([data-reading-bar])")];

type Look = { x: string; opacity: number };
const REST: Look = { x: "0px", opacity: 1 };

const slide = (from: Look, to: Look, fill: FillMode = "none") =>
  getParts().map((part) =>
    part.animate([from, to].map(({ x, opacity }) => ({ transform: `translateX(${x})`, opacity })), {
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : DURATION,
      easing: "ease-out",
      fill,
    }),
  );

/**
 * Povlačenje prstom prelazi na susednu stranu. Strana prati prst, a nova ulazi sa strane sa koje je povučena.
 * `findTarget` kaže kuda se ide: 1 je desno od ove (povlačenje nalevo), a -1 levo. null: na tu stranu se ne ide.
 * Obe funkcije moraju da budu iste u svakom iscrtavanju dok se strana ne promeni.
 */
export function useSwipePages({ findTarget, isGoing, go }: { findTarget: (side: 1 | -1) => string | null; isGoing: boolean; go: (href: string) => void }) {
  const pathname = usePathname();
  /** Sa koje strane ulazi nova: 1 je desna. */
  const enters = useRef<1 | -1 | null>(null);
  const leaving = useRef<Animation[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const restore = () => {
    clearTimeout(timer.current);
    for (const animation of leaving.current) animation.cancel();
    leaving.current = [];
  };

  useLayoutEffect(() => {
    restore();
    if (enters.current) slide({ x: `${enters.current * 30}%`, opacity: 0 }, REST);
    enters.current = null;
  }, [pathname]);

  // Ako se nova strana nije otvorila, stara se vraća na mesto.
  useEffect(() => {
    if (!isGoing) restore();
  }, [isGoing]);

  useEffect(() => {
    if (isGoing) return;
    let start: { x: number; y: number } | null = null;
    let side: 1 | -1 | null = null;
    let target: string | null = null;
    let distance = 0;
    let speed = 0;
    let last = { x: 0, time: 0 };

    const look = (): Look => ({ x: `${-side! * distance}px`, opacity: 1 - (distance / window.innerWidth) * 0.7 });
    const clear = () => {
      for (const part of getParts()) part.style.transform = part.style.opacity = "";
    };

    const open = (href: string, to: 1 | -1, from: Look) => {
      // Izbledela ostaje na ekranu dok nova ne stigne.
      leaving.current = slide(from, { x: `${-to * 30}%`, opacity: 0.3 }, "forwards");
      enters.current = to;
      go(href);
      // Korak kroz istoriju vodi pregledač, pa se ne vidi u `isGoing`.
      if (href !== BACK && href !== FORWARD) return;
      timer.current = setTimeout(() => {
        enters.current = null;
        restore();
      }, STEP_TIMEOUT);
    };

    /** Android javlja samo gotov pokret, pa strana prelazi odjednom. */
    const onEdge = (event: Event) => {
      const to = (event as CustomEvent<1 | -1>).detail;
      const href = side || leaving.current.length > 0 ? null : findTarget(to);
      if (href) open(href, to, REST);
    };

    const onStart = (event: TouchEvent) => {
      // Drugi prst prekida pokret.
      if (side) return finish(event);
      start = null;
      if (leaving.current.length > 0 || document.querySelector(BUSY) || !isFreeForSwipe(event)) return;
      const { clientX, clientY } = event.touches[0];
      start = { x: clientX, y: clientY };
      last = { x: clientX, time: event.timeStamp };
      distance = speed = 0;
    };

    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const { clientX, clientY } = event.touches[0];
      const left = start.x - clientX;
      if (!side) {
        const aside = Math.abs(clientY - start.y);
        if (Math.max(Math.abs(left), aside) < GESTURE_START) return;
        const wanted = left > 0 ? 1 : -1;
        target = Math.abs(left) > aside && event.cancelable ? findTarget(wanted) : null;
        if (!target) {
          start = null;
          return;
        }
        side = wanted;
      }
      event.preventDefault(); // da pregledač ne ode nazad ili ne skroluje
      speed = (side * (last.x - clientX)) / Math.max(1, event.timeStamp - last.time);
      last = { x: clientX, time: event.timeStamp };
      distance = Math.max(0, side * left);
      const { x, opacity } = look();
      for (const part of getParts()) {
        part.style.transform = `translateX(${x})`;
        part.style.opacity = String(opacity);
      }
    };

    const finish = (event: TouchEvent) => {
      start = null;
      if (!side) return;
      // Prst koji je pre puštanja zastao više nije brz.
      const isFast = speed > SPEED && event.timeStamp - last.time < 100 && distance > GESTURE_START * 5;
      const from = look();
      clear();
      if (event.type === "touchend" && target && (distance > window.innerWidth * DISTANCE || isFast)) {
        open(target, side, from);
      } else slide(from, REST);
      side = null;
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", finish);
    document.addEventListener("touchcancel", finish);
    document.addEventListener(EDGE_SWIPE, onEdge);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", finish);
      document.removeEventListener("touchcancel", finish);
      document.removeEventListener(EDGE_SWIPE, onEdge);
      if (side) clear();
    };
  }, [findTarget, isGoing, go]);
}
