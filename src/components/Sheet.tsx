"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import styles from "./ui.module.css";
import { useSwipeClose } from "./useSwipeClose";

/** Prozor koji na telefonu izlazi odozdo i zatvara se povlačenjem nadole, a na računaru stoji na sredini. */
export function Sheet({
  title,
  isDirty,
  onClose,
  children,
}: {
  title: string;
  /** Kad ima nesačuvanih izmena, prozor se zatvara samo dugmetom, a ne dodirom pored njega ni povlačenjem. */
  isDirty: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  /** Povlačenje klizača koje se završi pored prozora ne sme da ga zatvori. */
  const isPressedOutside = useRef(false);
  useSwipeClose(ref, "down", !isDirty);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby={titleId}
      onClose={() => {
        // U razvoju React dva puta pokreće efekat, pa „close“ može da stigne i dok je prozor otvoren.
        if (!ref.current?.open) onClose();
      }}
      onPointerDown={(event) => {
        isPressedOutside.current = event.target === ref.current;
      }}
      onClick={(event) => {
        if (event.target === ref.current && isPressedOutside.current && !isDirty) ref.current?.close();
      }}
    >
      <div className={styles.sheetBody}>
        <header className={styles.sheetHeader} data-sheet-header>
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Zatvori"
            title={isDirty ? "Zatvori bez čuvanja" : "Zatvori"}
            onClick={() => ref.current?.close()}
          >
            <X size={24} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
