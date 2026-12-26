import { useRef } from "react";

const HOLD = 500;

/** Dugme koje na dodir radi jedno, a kad se zadrži drugo. Bez `onHold` zadržan dodir je običan. */
export function useHold(onClick: () => void, onHold: (() => void) | null) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wasHeld = useRef(false);
  const cancel = () => clearTimeout(timer.current);
  return {
    onPointerDown: (event: React.PointerEvent) => {
      cancel();
      wasHeld.current = false;
      if (!onHold || event.button !== 0) return;
      timer.current = setTimeout(() => {
        wasHeld.current = true;
        navigator.vibrate?.(20);
        onHold();
      }, HOLD);
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    // Android na zadržan dodir otvara svoj meni.
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
    onClick: (event: React.MouseEvent) => {
      // Posle zadržavanja stiže i običan klik. Sa tastature (detail 0) nema zadržavanja.
      if (wasHeld.current && event.detail > 0) {
        wasHeld.current = false;
        return;
      }
      onClick();
    },
  };
}
