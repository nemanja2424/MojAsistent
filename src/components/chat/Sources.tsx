"use client";

import { ExternalLink, Globe } from "lucide-react";
import { useState } from "react";
import { siteName, type Source } from "@/lib/sources";
import { Sheet } from "../Sheet";
import styles from "./chat.module.css";

/** Strane na koje se odgovor poziva. U razgovoru je samo dugme, a spisak je u prozoru. */
export function Sources({ sources }: { sources: Source[] }) {
  const [isOpen, setIsOpen] = useState(false);
  if (sources.length === 0) return null;
  return (
    <>
      <button type="button" className={styles.sourcesButton} aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
        <Globe size={16} aria-hidden="true" />
        Izvori
        <span>{sources.length}</span>
      </button>
      {isOpen && (
        <Sheet title="Izvori" isDirty={false} onClose={() => setIsOpen(false)}>
          <ul className={styles.sources}>
            {sources.map(({ url, title }) => (
              <li key={url}>
                <a href={url} target="_blank" rel="noreferrer">
                  <span>
                    <strong>{title}</strong>
                    <span>{siteName(url)}</span>
                  </span>
                  <ExternalLink size={18} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}
