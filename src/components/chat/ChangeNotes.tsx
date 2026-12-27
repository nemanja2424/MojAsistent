"use client";

import { Archive, ArchiveRestore, Ban, Bell, BellOff, CalendarClock, CalendarPlus, CircleCheck, PencilLine, Plus, Repeat, Trash2, Undo2 } from "lucide-react";
import { cancelRajkaChange, confirmRajkaChange, undoRajkaChange } from "@/actions/changes";
import { canUndo, CHANGE_LABELS, CONFIRM_BUTTONS, type ChangeKind, type ChangeNote } from "@/lib/change-tools";
import { useAction } from "../AppProvider";
import ui from "../ui.module.css";
import styles from "./memory.module.css";
import { RefLink } from "./PlannerRefs";

const ICONS: Record<ChangeKind, typeof CalendarPlus> = {
  add: CalendarPlus, move: CalendarClock, edit: PencilLine, finish: CircleCheck, reopen: Undo2, drop: Ban, delete: Trash2, follow: PencilLine, repeat: Repeat,
  stop: Ban, check: CircleCheck, uncheck: Undo2, habit_add: Plus, habit_edit: PencilLine, habit_archive: Archive, habit_restore: ArchiveRestore, habit_delete: Trash2,
  reminder_add: Bell, reminder_edit: Bell, reminder_delete: BellOff,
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
  const isFinal = !canUndo(kind);
  const label = state === "undone" ? "Poništeno:" : state === "cancelled" ? "Nije urađeno:" : isWaiting ? CHANGE_LABELS[kind].ask : `${CHANGE_LABELS[kind].done}:`;
  return (
    <li data-undone={state === "undone" || state === "cancelled" || undefined} data-waiting={isWaiting || undefined}>
      <Icon size={16} aria-hidden="true" />
      <span>
        <strong>{label}</strong>{" "}
        {ref ? <RefLink groups={[{ keys: [], refs: [{ ...ref, title, day: null, status: null }] }]}>{title}</RefLink> : title}
        {details && `, ${details}`}
      </span>
      {state === "done" && canUndo(kind) && (
        <button type="button" disabled={pending} aria-label={`Poništi: ${title}`} onClick={() => run(() => undoRajkaChange(id))}>
          Poništi
        </button>
      )}
      {isWaiting && (
        <div>
          <button type="button" className={ui.chip} disabled={pending} onClick={() => run(() => cancelRajkaChange(id))}>
            Odustani
          </button>
          <button type="button" className={ui.chip} data-main={isFinal ? "danger" : ""} disabled={pending} onClick={() => run(() => confirmRajkaChange(id))}>
            {isFinal ? CONFIRM_BUTTONS.erase : CONFIRM_BUTTONS.other}
          </button>
        </div>
      )}
    </li>
  );
}
