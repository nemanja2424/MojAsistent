"use client";

import { CalendarClock, CalendarPlus, CircleCheck, PencilLine, Undo2 } from "lucide-react";
import { cancelRajkaChange, confirmRajkaChange, undoRajkaChange } from "@/actions/changes";
import { CHANGE_LABELS, type ChangeKind, type ChangeNote } from "@/lib/change-tools";
import { useAction } from "../AppProvider";
import ui from "../ui.module.css";
import styles from "./memory.module.css";
import { RefLink } from "./PlannerRefs";

const ICONS: Record<ChangeKind, typeof CalendarPlus> = {
  add: CalendarPlus, move: CalendarClock, edit: PencilLine, finish: CircleCheck, reopen: Undo2, check: CircleCheck, uncheck: Undo2,
};

/** Ispod odgovora: šta je Rajka promenila u obavezama i navikama, i šta čeka potvrdu. */
export function ChangeNotes({ changes }: { changes: ChangeNote[] }) {
  if (changes.length === 0) return null;
  return (
    <ul className={styles.notes} aria-label="Šta je Rajka promenila">
      {changes.map((change) => (
        <Note key={change.id} change={change} />
      ))}
    </ul>
  );
}

function Note({ change: { id, kind, title, details, state, ref } }: { change: ChangeNote }) {
  const { pending, run } = useAction();
  const Icon = ICONS[kind];
  const isWaiting = state === "pending";
  const label = state === "undone" ? "Poništeno:" : state === "cancelled" ? "Nije urađeno:" : isWaiting ? CHANGE_LABELS[kind].ask : `${CHANGE_LABELS[kind].done}:`;
  return (
    <li data-undone={state === "undone" || state === "cancelled" || undefined} data-waiting={isWaiting || undefined}>
      <Icon size={16} aria-hidden="true" />
      <span>
        <strong>{label}</strong>{" "}
        {ref ? <RefLink groups={[{ keys: [], refs: [{ ...ref, title, day: null, status: null }] }]}>{title}</RefLink> : title}
        {details && `, ${details}`}
      </span>
      {state === "done" && (
        <button type="button" disabled={pending} aria-label={`Poništi: ${title}`} onClick={() => run(() => undoRajkaChange(id))}>
          Poništi
        </button>
      )}
      {isWaiting && (
        <div>
          <button type="button" className={ui.chip} disabled={pending} onClick={() => run(() => cancelRajkaChange(id))}>
            Odustani
          </button>
          <button type="button" className={ui.chip} data-main="" disabled={pending} onClick={() => run(() => confirmRajkaChange(id))}>
            Potvrdi
          </button>
        </div>
      )}
    </li>
  );
}
