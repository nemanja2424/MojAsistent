import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { GESTURE_START, isFreeForSwipe } from "./gestures";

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
 * `next` je strana desno od ove (povlačenje nalevo), a `previous` levo. null: na tu stranu se ne ide.
 * `go` mora da bude ista funkcija u svakom iscrtavanju.
 */
export function useSwipePages({ previous, next, isGoing, go }: { previous: string | null; next: string | null; isGoing: boolean; go: (href: string) => void }) {
  const pathname = usePathname();
  /** Sa koje strane ulazi nova: 1 je desna. */
  const enters = useRef<1 | -1 | null>(null);
  const leaving = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    if (enters.current) slide({ x: `${enters.current * 30}%`, opacity: 0 }, REST);
    enters.current = null;
  }, [pathname]);

  // Ako se nova strana nije otvorila, stara se vraća na mesto.
  useEffect(() => {
    if (isGoing) return;
    for (const animation of leaving.current) animation.cancel();
    leaving.current = [];
  }, [isGoing]);

  useEffect(() => {
    if (isGoing || (!previous && !next)) return;
    let start: { x: number; y: number } | null = null;
    let side: 1 | -1 | null = null;
    let distance = 0;
    let speed = 0;
    let last = { x: 0, time: 0 };

    const look = (): Look => ({ x: `${-side! * distance}px`, opacity: 1 - (distance / window.innerWidth) * 0.7 });
    const clear = () => {
      for (const part of getParts()) part.style.transform = part.style.opacity = "";
    };

    const onStart = (event: TouchEvent) => {
      // Drugi prst prekida pokret.
      if (side) return finish(event);
      start = null;
      if (document.querySelector(BUSY) || !isFreeForSwipe(event)) return;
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
        if (Math.abs(left) <= aside || !event.cancelable || !(left > 0 ? next : previous)) {
          start = null;
          return;
        }
        side = left > 0 ? 1 : -1;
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
      const href = side === 1 ? next : previous;
      const from = look();
      clear();
      if (event.type === "touchend" && href && (distance > window.innerWidth * DISTANCE || isFast)) {
        // Izbledela ostaje na ekranu dok nova ne stigne.
        leaving.current = slide(from, { x: `${-side * 30}%`, opacity: 0.3 }, "forwards");
        enters.current = side;
        go(href);
      } else slide(from, REST);
      side = null;
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", finish);
    document.addEventListener("touchcancel", finish);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", finish);
      document.removeEventListener("touchcancel", finish);
      if (side) clear();
    };
  }, [previous, next, isGoing, go]);
}
