"use client";

import { useId, useState } from "react";
import { deleteItem, setItemStatus, updateItem } from "@/actions/items";
import type { Item, ItemInput } from "@/lib/types";
import { MAX_NOTE, MAX_TITLE } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";
import { ItemFields } from "./ItemFields";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

export function ItemSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const id = useId();
  const [original] = useState<ItemInput>({
    kind: item.kind,
    title: item.title,
    note: item.note,
    areaId: item.areaId,
    dueDate: item.dueDate,
    dueTime: item.dueTime,
    endTime: item.endTime,
  });
  const [draft, setDraft] = useState(original);
  const [error, setError] = useState("");
  const isDirty = (Object.keys(original) as (keyof ItemInput)[]).some((key) => draft[key] !== original[key]);

  const setStatus = (status: Item["status"], message: string) =>
    run(() => setItemStatus(item.id, status), {
      onError: setError,
      onSuccess: () => {
        showToast({ message, undo: () => setItemStatus(item.id, item.status) });
        onClose();
      },
    });

  return (
    <Sheet title={item.kind === "decision" ? "Odluka" : "Zadatak"} isDirty={isDirty} onClose={onClose}>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          setError("");
          run(() => updateItem(item.id, draft), {
            onError: setError,
            onSuccess: () => {
              showToast({ message: "Sačuvano." });
              onClose();
            },
          });
        }}
      >
        <div className={styles.field}>
          <label htmlFor={`${id}-title`}>Naziv</label>
          <input
            id={`${id}-title`}
            className={styles.input}
            value={draft.title}
            maxLength={MAX_TITLE}
            autoComplete="off"
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          />
        </div>
        <ItemFields value={draft} onChange={(details) => setDraft({ ...draft, ...details })} />
        <div className={styles.field}>
          <label htmlFor={`${id}-note`}>Beleška</label>
          <textarea
            id={`${id}-note`}
            className={styles.input}
            rows={4}
            maxLength={MAX_NOTE}
            value={draft.note}
            onChange={(event) => setDraft({ ...draft, note: event.target.value })}
          />
        </div>
        <p role="alert" className={styles.error}>
          {error}
        </p>
        <button type="submit" className="button" disabled={pending || !isDirty}>
          {pending ? "Čuvam…" : "Sačuvaj"}
        </button>
        <div className={styles.buttonRow}>
          {item.status === "open" ? (
            <button
              type="button"
              className="button secondary"
              title="Sklanja iz plana, a ostaje među zatvorenima"
              disabled={pending || isDirty}
              onClick={() => setStatus("dropped", `Odustao: ${item.title}`)}
            >
              Odustajem
            </button>
          ) : (
            <button
              type="button"
              className="button secondary"
              title="Ponovo otvara ovu stavku"
              disabled={pending || isDirty}
              onClick={() => setStatus("open", `Ponovo otvoreno: ${item.title}`)}
            >
              Vrati u plan
            </button>
          )}
          <ConfirmButton
            label="Obriši"
            confirmLabel="Obriši zauvek?"
            hint="Briše zauvek, traži još jedan dodir"
            disabled={pending}
            onConfirm={() =>
              run(() => deleteItem(item.id), {
                onError: setError,
                onSuccess: () => {
                  showToast({ message: "Obrisano." });
                  onClose();
                },
              })
            }
          />
        </div>
      </form>
    </Sheet>
  );
}
