import { useRef } from "react";

const HOLD = 500;

/** Dugme ili link koji na dodir radi jedno, a kad se zadrži drugo. Bez `onHold` zadržan dodir je običan. */
export function useHold(onClick: () => void, onHold: (() => void) | null) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wasHeld = useRef(false);
  const isMain = useRef(true);
  const cancel = () => clearTimeout(timer.current);
  return {
    onPointerDown: (event: React.PointerEvent) => {
      cancel();
      wasHeld.current = false;
      isMain.current = event.button === 0;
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
    // Android na zadržan dodir otvara svoj meni. Desni klik mišem ga i dalje otvara.
    onContextMenu: (event: React.MouseEvent) => {
      if (isMain.current) event.preventDefault();
    },
    onClick: (event: React.MouseEvent) => {
      // Posle zadržavanja stiže i običan klik. Sa tastature (detail 0) nema zadržavanja.
      if (wasHeld.current && event.detail > 0) {
        wasHeld.current = false;
        event.preventDefault(); // da link ne otvori i svoju stranu
        return;
      }
      onClick();
    },
  };
}
