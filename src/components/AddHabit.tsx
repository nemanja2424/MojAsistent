"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { HabitSheet } from "./HabitSheet";
import styles from "./ui.module.css";

/** `suggestions` su početne navike koje još nisu dodate. */
export function AddHabit({ suggestions }: { suggestions: string[] }) {
  const [name, setName] = useState<string | null>(null);
  if (suggestions.length === 0) return null;
  return (
    <div className={`${styles.chips} ${styles.addHabit}`} role="group" aria-label="Predlozi">
      {suggestions.map((suggestion) => (
        <button key={suggestion} type="button" className={styles.chip} title="Dodaj ovu naviku" onClick={() => setName(suggestion)}>
          <Plus size={16} aria-hidden="true" />
          {suggestion}
        </button>
      ))}
      {name !== null && <HabitSheet suggestedName={name} onClose={() => setName(null)} />}
    </div>
  );
}
