"use client";

import { NotebookPen } from "lucide-react";
import { acceptRule, undoMemoryChange } from "@/actions/memory";
import type { MemoryChange } from "@/lib/memory-rules";
import { useAction } from "../AppProvider";
import styles from "./memory.module.css";

const LABELS: Record<MemoryChange["kind"], string> = {
  add: "Zapamtila", update: "Izmenila", merge: "Spojila", forget: "Zaboravila", rule: "Novo pravilo", offer: "Da bude pravilo?", problem: "",
};

/** Ispod odgovora: šta je Rajka posle njega zapamtila, sa dugmetom da se to vrati. */
export function MemoryNotes({ changes }: { changes: MemoryChange[] }) {
  if (changes.length === 0) return null;
  return (
    <ul className={styles.notes}>
      {changes.map((change) => (
        <Note key={change.id} change={change} />
      ))}
    </ul>
  );
}

function Note({ change: { id, kind, oldText, newText, isUndone } }: { change: MemoryChange }) {
  const { pending, run } = useAction();
  const label = isUndone ? "Poništeno" : LABELS[kind];
  return (
    <li data-undone={isUndone || undefined}>
      <NotebookPen size={16} aria-hidden="true" />
      <span title={oldText ? `Ranije: ${oldText}` : undefined}>
        {label && <strong>{label}: </strong>}
        {newText}
      </span>
      {!isUndone && kind !== "problem" && (
        <button type="button" disabled={pending} onClick={() => run(() => (kind === "offer" ? acceptRule(id) : undoMemoryChange(id)))}>
          {kind === "offer" ? "Neka bude" : "Poništi"}
        </button>
      )}
    </li>
  );
}
