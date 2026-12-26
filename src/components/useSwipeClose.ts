import { useEffect, type RefObject } from "react";
import { isOnEdge } from "./gestures";

/** Prst mora ovoliko da se pomeri da bi se znalo da li pomera prozor ili radi nešto drugo. */
const START = 6;
/** Prozor se zatvara posle ovolikog pomeraja, ili posle kraćeg ali brzog pokreta (piksela u milisekundi). */
const CLOSE_DISTANCE = 110;
const CLOSE_SPEED = 0.5;
const DURATION = 200;

/**
 * Prozor se zatvara povlačenjem prstom, i kad pokret krene pored njega.
 * - „down“: prozor koji izlazi odozdo. Za zaglavlje uvek, a za sadržaj kad je skrolovan na vrh.
 * - „right“: prozor koji izlazi sa desne strane.
 * Kad postoji `onBlocked`, prozor se posle povlačenja vrati na mesto, a ono pita šta sa nesačuvanim.
 */
export function useSwipeClose(ref: RefObject<HTMLDialogElement | null>, direction: "down" | "right", onBlocked: (() => void) | null = null) {
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const isDown = direction === "down";
    const axis = isDown ? "translateY" : "translateX";
    let start: { x: number; y: number } | null = null;
    let isDragging = false;
    let isClosing = false;
    let distance = 0;
    let speed = 0;
    let last = { position: 0, time: 0 };

    const slide = (from: number, to: string) =>
      dialog.animate([{ transform: `${axis}(${from}px)` }, { transform: `${axis}(${to})` }], {
        duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : DURATION,
        easing: "ease-out",
        fill: "forwards",
      });

    const onStart = (event: TouchEvent) => {
      start = null;
      if (!dialog.open || isDragging || isClosing || event.touches.length !== 1 || (!isDown && isOnEdge(event))) return;
      // Na širokom ekranu prozor stoji na sredini, pa nema gde da se spusti.
      if (isDown && window.matchMedia("(min-width: 48rem)").matches) return;
      const target = event.target as Element;
      // Pokret pripada prozoru koji je na vrhu, i kad je drugi otvoren ispod njega.
      const touched = target.closest("dialog") ?? [...document.querySelectorAll("dialog[open]")].at(-1);
      if (touched !== dialog) return;
      const isBeside = target === dialog || !dialog.contains(target);
      // Klizač i polje za tekst imaju svoje pokrete.
      if (target.closest(isDown ? 'input[type="range"], textarea' : "input, textarea")) return;
      if (isDown && dialog.scrollTop > 0 && !isBeside && !target.closest("[data-sheet-header]")) return;
      const { clientX, clientY } = event.touches[0];
      start = { x: clientX, y: clientY };
      last = { position: isDown ? clientY : clientX, time: event.timeStamp };
      distance = 0;
      speed = 0;
    };

    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const { clientX, clientY } = event.touches[0];
      const position = isDown ? clientY : clientX;
      const moved = isDown ? clientY - start.y : clientX - start.x;
      if (!isDragging) {
        const aside = Math.abs(isDown ? clientX - start.x : clientY - start.y);
        if (Math.max(Math.abs(moved), aside) < START) return;
        if (moved <= aside || event.touches.length !== 1 || !event.cancelable) {
          start = null;
          return;
        }
        isDragging = true;
      }
      event.preventDefault();
      speed = (position - last.position) / Math.max(1, event.timeStamp - last.time);
      last = { position, time: event.timeStamp };
      distance = Math.max(0, moved);
      dialog.style.transform = `${axis}(${distance}px)`;
    };

    const finish = async (event: TouchEvent) => {
      start = null;
      if (!isDragging) return;
      isDragging = false;
      // Prst koji je pre puštanja zastao više nije brz.
      const isFast = speed > CLOSE_SPEED && event.timeStamp - last.time < 100;
      const isFar = event.type === "touchend" && (distance > CLOSE_DISTANCE || (isFast && distance > START * 4));
      isClosing = isFar && !onBlocked;
      if (isFar) onBlocked?.();
      const animation = slide(distance, isClosing ? "100%" : "0");
      dialog.style.transform = "";
      await animation.finished.catch(() => {});
      if (isClosing) dialog.close();
      isClosing = false;
      animation.cancel();
    };

    // Prati se ceo ekran, a ne samo prozor: pokret iznad niskog prozora pregledač ume da uzme za skrolovanje strane iza njega.
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false }); // inače pregledač skroluje umesto povlačenja
    document.addEventListener("touchend", finish);
    document.addEventListener("touchcancel", finish);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", finish);
      document.removeEventListener("touchcancel", finish);
      dialog.style.transform = "";
    };
  }, [ref, direction, onBlocked]);
}
