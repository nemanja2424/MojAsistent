"use client";

import { X } from "lucide-react";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./ui.module.css";
import { useSwipeClose } from "./useSwipeClose";

/** Prozor koji na telefonu izlazi odozdo i zatvara se povlačenjem nadole, a na računaru stoji na sredini. */
export function Sheet({
  title,
  isDirty,
  isOpen = true,
  onDiscard,
  onClose,
  children,
}: {
  title: string;
  /** Kad ima nesačuvanih izmena, dodir pored prozora ga ne zatvara, a povlačenje, Esc i „nazad“ prvo pitaju. */
  isDirty: boolean;
  /** Zatvoren prozor koji ostaje na strani čuva ono što je u njemu upisano. */
  isOpen?: boolean;
  /** Kad postoji, upisano ostaje i posle zatvaranja, a odbacuje se samo na X. */
  onDiscard?: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  /** Povlačenje klizača koje se završi pored prozora ne sme da ga zatvori. */
  const isPressedOutside = useRef(false);
  const isBlocked = isDirty && !onDiscard;
  const [isAsking, setIsAsking] = useState(false);
  if (isAsking && !isBlocked) setIsAsking(false);
  const ask = useCallback(() => {
    setIsAsking(true);
    ref.current?.scrollTo({ top: 0 });
  }, []);
  useSwipeClose(ref, "down", isBlocked ? ask : null);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog.close();
  }, [isOpen]);

  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Esc ili „nazad“ na telefonu. Isti događaj šalje i odustajanje od izbora fajla u prozoru.
        if (event.target !== ref.current || !isBlocked) return;
        event.preventDefault();
        ask();
      }}
      onClose={() => {
        // U razvoju React dva puta pokreće efekat, pa „close“ može da stigne i dok je prozor otvoren.
        if (!ref.current?.open) onClose();
      }}
      onPointerDown={(event) => {
        isPressedOutside.current = event.target === ref.current;
      }}
      onClick={(event) => {
        if (event.target === ref.current && isPressedOutside.current && !isBlocked) ref.current?.close();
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
            onClick={() => (onDiscard ? onDiscard() : ref.current?.close())}
          >
            <X size={24} aria-hidden="true" />
          </button>
        </header>
        {isAsking && (
          <div className={styles.unsaved} role="alert">
            <p>Izmene nisu sačuvane.</p>
            <div className={styles.buttonRow}>
              <button type="button" className="button secondary" onClick={() => ref.current?.close()}>
                Odbaci
              </button>
              <button type="button" className="button" onClick={() => setIsAsking(false)}>
                Nastavi izmenu
              </button>
            </div>
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}
