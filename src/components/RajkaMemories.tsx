"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteAllMemories, saveMemory, setMemoryKept } from "@/actions/memory";
import type { Memory } from "@/lib/memory-rules";
import { MAX_MEMORIES, MAX_MEMORY } from "@/lib/rajka-settings";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";
import settings from "./settings.module.css";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

/** Spisak onoga što je Rajka sama zapamtila. */
export function MemoriesSheet({ memories, onClose }: { memories: Memory[]; onClose: () => void }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const [draft, setDraft] = useState<Memory | null>(null);
  const [error, setError] = useState("");
  const isDirty = draft !== null && draft.content.trim() !== memories.find(({ id }) => id === draft.id)?.content;
  const edit = (memory: Memory | null) => {
    setDraft(memory);
    setError("");
  };
  return (
    <Sheet title="Rajka je zapamtila" isDirty={isDirty} onClose={onClose}>
      {memories.length === 0 ? (
        <p className={styles.muted}>Još ništa. Pamti sama kad u privatnom chatu pomeneš nešto trajno, ili kad kažeš „zapamti da…“.</p>
      ) : (
        <>
          <p className={settings.note}>
            {memories.length} od {MAX_MEMORIES}. Rajka ovo zna u svim privatnim chatovima.
          </p>
          <ul className={styles.list}>
            {memories.map((memory) => (
              <li key={memory.id} className={styles.item}>
                {draft?.id === memory.id ? (
                  <form
                    noValidate
                    className={settings.memoryForm}
                    onSubmit={(event) => {
                      event.preventDefault();
                      run(() => saveMemory(draft.id, draft.content), { onError: setError, onSuccess: () => edit(null) });
                    }}
                  >
                    <label className={styles.srOnly} htmlFor="memory-text">
                      Tekst stavke
                    </label>
                    <textarea
                      id="memory-text"
                      className={styles.input}
                      rows={3}
                      maxLength={MAX_MEMORY}
                      aria-describedby="memory-error"
                      aria-invalid={error ? true : undefined}
                      autoFocus
                      value={draft.content}
                      onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                    />
                    <p id="memory-error" role="alert" className={styles.error}>
                      {error}
                    </p>
                    <div className={styles.buttonRow}>
                      <button type="button" className="button secondary" onClick={() => edit(null)}>
                        Otkaži
                      </button>
                      <button type="submit" className="button" disabled={pending || !isDirty}>
                        Sačuvaj
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className={settings.memory}>
                    <span>{memory.content}</span>
                    <button type="button" className={styles.iconButton} aria-label={`Izmeni: ${memory.content}`} title="Izmeni" disabled={isDirty} onClick={() => edit(memory)}>
                      <Pencil size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={styles.iconButton}
                      aria-label={`Obriši: ${memory.content}`}
                      title="Obriši"
                      disabled={pending}
                      onClick={() =>
                        run(() => setMemoryKept(memory.id, false), {
                          onSuccess: () => showToast({ message: "Rajka je ovo zaboravila.", undo: () => setMemoryKept(memory.id, true) }),
                        })
                      }
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className={settings.add}>
            <ConfirmButton
              label="Obriši sve"
              confirmLabel="Obriši sve zauvek?"
              hint="Briše ceo spisak, traži još jedan dodir"
              disabled={pending}
              onConfirm={() => run(() => deleteAllMemories(), { onSuccess: () => showToast({ message: "Obrisano je sve što je Rajka zapamtila." }) })}
            />
          </div>
        </>
      )}
    </Sheet>
  );
}
