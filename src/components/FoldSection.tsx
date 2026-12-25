"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { FOLDED_COOKIE, readFolded } from "@/lib/folded";
import { SelectAll, useBulk } from "./Bulk";
import styles from "./ui.module.css";

// Kolačić, a ne localStorage: server odmah iscrta skupljeno, pa se lista ne pomera posle učitavanja.
const savedFolded = () => {
  const entry = document.cookie.split("; ").find((part) => part.startsWith(`${FOLDED_COOKIE}=`));
  return readFolded(entry?.slice(FOLDED_COOKIE.length + 1));
};

function saveFolded(name: string, isFolded: boolean) {
  const names = new Set(savedFolded());
  if (isFolded) names.add(name);
  else names.delete(name);
  document.cookie = `${FOLDED_COOKIE}=${[...names].join(".")}; path=/; max-age=31536000; samesite=lax`;
}

/** Sekcija koja se skuplja dodirom na naslov. Uređaj pamti šta je skupljeno. */
export function FoldSection({
  name,
  title,
  subtitle,
  count,
  selectIds,
  isFolded: initial,
  children,
}: {
  /** Oznaka pod kojom se pamti, bez razmaka i tačaka. */
  name: string;
  title: string;
  subtitle?: string;
  count: number;
  /** Stavke koje dugme „Izaberi grupu“ označava dok traje izbor. */
  selectIds: string[];
  isFolded: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  const bulk = useBulk();
  // Povratak na stranu može da koristi stariji odgovor servera, pa u pregledaču važi kolačić.
  const [isFolded, setIsFolded] = useState(() =>
    typeof document === "undefined" ? initial : savedFolded().includes(name),
  );
  // Dok traje izbor vidi se sve što „Izaberi sve“ označava.
  const isSelecting = Boolean(bulk?.isActive);
  const isOpen = isSelecting || !isFolded;
  const heading = (
    <>
      {title}
      {subtitle && <span>{subtitle}</span>}
    </>
  );

  return (
    <section className={`${styles.section} ${styles.fold}`} aria-labelledby={id}>
      <div className={styles.sectionHeader}>
        <h2 id={id}>
          {isSelecting ? (
            heading
          ) : (
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={`${id}-list`}
              title={isOpen ? "Skupi" : "Raširi"}
              onClick={() => {
                saveFolded(name, !isFolded);
                setIsFolded(!isFolded);
              }}
            >
              <span className={styles.foldTitle}>{heading}</span>
              <small>{count}</small>
              <ChevronDown size={20} aria-hidden="true" />
            </button>
          )}
        </h2>
        <SelectAll ids={selectIds} label={title} />
      </div>
      <ul id={`${id}-list`} className={styles.list} hidden={!isOpen}>
        {children}
      </ul>
    </section>
  );
}
