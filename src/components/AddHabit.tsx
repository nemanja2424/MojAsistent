"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { HabitSheet } from "./HabitSheet";
import styles from "./ui.module.css";

/** `suggestions` su početne navike koje još nisu dodate. */
export function AddHabit({ suggestions }: { suggestions: string[] }) {
  const [name, setName] = useState<string | null>(null);
  return (
    <div className={styles.addHabit}>
      {suggestions.length > 0 && (
        <div className={styles.chips} role="group" aria-label="Predlozi">
          {suggestions.map((suggestion) => (
            <button key={suggestion} type="button" className={styles.chip} title="Dodaj ovu naviku" onClick={() => setName(suggestion)}>
              <Plus size={16} aria-hidden="true" />
              {suggestion}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="button secondary" title="Napravi svoju naviku" aria-haspopup="dialog" onClick={() => setName("")}>
        Dodaj naviku
      </button>
      {name !== null && <HabitSheet suggestedName={name} onClose={() => setName(null)} />}
    </div>
  );
}
