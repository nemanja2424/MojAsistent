import { useEffect, type RefObject } from "react";

const START = 6;
const OPEN_DISTANCE = 60;
/** Polja, prozori i grafikoni imaju svoje pokrete. */
const OWN_GESTURES = "dialog, input, textarea, .recharts-wrapper";

/** Tabela ili kod koji se i sam pomera levo-desno. */
function isInSideScroller(target: Element, root: Element): boolean {
  for (let element: Element | null = target; element && element !== root; element = element.parentElement) {
    if (element.scrollWidth > element.clientWidth && ["auto", "scroll"].includes(getComputedStyle(element).overflowX)) return true;
  }
  return false;
}

/** Povlačenje prstom sdesna nalevo. `onOpen` mora da bude ista funkcija u svakom iscrtavanju. */
export function useSwipeOpen(ref: RefObject<HTMLElement | null>, onOpen: () => void) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let start: { x: number; y: number } | null = null;
    let isSideways = false;

    const onStart = (event: TouchEvent) => {
      start = null;
      isSideways = false;
      const target = event.target as Element;
      if (event.touches.length !== 1 || target.closest(OWN_GESTURES) || isInSideScroller(target, root)) return;
      if (window.getSelection()?.isCollapsed === false) return; // prst tada pomera izbor teksta
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const left = start.x - event.touches[0].clientX;
      const aside = Math.abs(event.touches[0].clientY - start.y);
      if (!isSideways) {
        if (Math.max(Math.abs(left), aside) < START) return;
        if (left <= aside || event.touches.length !== 1 || !event.cancelable) {
          start = null;
          return;
        }
        isSideways = true;
      }
      event.preventDefault(); // da pregledač ne ode na drugu stranu
      if (left < OPEN_DISTANCE) return;
      start = null;
      onOpen();
    };
    const onEnd = () => {
      start = null;
    };

    root.addEventListener("touchstart", onStart, { passive: true });
    root.addEventListener("touchmove", onMove, { passive: false });
    root.addEventListener("touchend", onEnd);
    root.addEventListener("touchcancel", onEnd);
    return () => {
      root.removeEventListener("touchstart", onStart);
      root.removeEventListener("touchmove", onMove);
      root.removeEventListener("touchend", onEnd);
      root.removeEventListener("touchcancel", onEnd);
    };
  }, [ref, onOpen]);
}
