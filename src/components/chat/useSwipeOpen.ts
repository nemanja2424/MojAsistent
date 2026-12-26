import { useEffect, type RefObject } from "react";
import { EDGE_SWIPE, GESTURE_START, isFreeForSwipe } from "../gestures";

const OPEN_DISTANCE = 60;

/** Povlačenje prstom sdesna nalevo. Suprotan pokret vodi na Plan (`useSwipePages`). `onOpen` mora da bude ista funkcija u svakom iscrtavanju. */
export function useSwipeOpen(ref: RefObject<HTMLElement | null>, onOpen: () => void) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let start: { x: number; y: number } | null = null;
    let isSideways = false;

    const onStart = (event: TouchEvent) => {
      start = null;
      isSideways = false;
      if (!isFreeForSwipe(event)) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const left = start.x - event.touches[0].clientX;
      const aside = Math.abs(event.touches[0].clientY - start.y);
      if (!isSideways) {
        if (Math.max(Math.abs(left), aside) < GESTURE_START) return;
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
    const onEdge = (event: Event) => {
      if ((event as CustomEvent<number>).detail === 1) onOpen();
    };

    root.addEventListener("touchstart", onStart, { passive: true });
    root.addEventListener("touchmove", onMove, { passive: false });
    root.addEventListener("touchend", onEnd);
    root.addEventListener("touchcancel", onEnd);
    document.addEventListener(EDGE_SWIPE, onEdge);
    return () => {
      root.removeEventListener("touchstart", onStart);
      root.removeEventListener("touchmove", onMove);
      root.removeEventListener("touchend", onEnd);
      root.removeEventListener("touchcancel", onEnd);
      document.removeEventListener(EDGE_SWIPE, onEdge);
    };
  }, [ref, onOpen]);
}
