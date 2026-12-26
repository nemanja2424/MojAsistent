"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { findPage } from "./pageHistory";
import styles from "./shell.module.css";

/** Vodi na stranu iznad ove. Ne pravi nov korak u istoriji, da povlačenje unazad ne bi vrtelo iste dve strane. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      replace
      className={styles.back}
      data-back
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return; // otvara se u novoj kartici
        const previous = findPage(-1);
        if (previous?.pathname !== href.split("?")[0]) return;
        event.preventDefault();
        window.history.go(previous.steps);
      }}
    >
      <ChevronLeft size={20} aria-hidden="true" />
      {label}
    </Link>
  );
}
