"use client";

import { deleteHabit, setHabitArchived } from "@/actions/habits";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";
import styles from "./ui.module.css";

export function ArchivedHabit({ id, name }: { id: string; name: string }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  return (
    <li className={`${styles.item} ${styles.archived}`}>
      <span>{name}</span>
      <div className={styles.buttonRow}>
        <button
          type="button"
          className="button secondary"
          title="Vrati među aktivne navike"
          disabled={pending}
          onClick={() =>
            run(() => setHabitArchived(id, false), { onSuccess: () => showToast({ message: `Vraćeno: ${name}` }) })
          }
        >
          Vrati
        </button>
        <ConfirmButton
          label="Obriši"
          confirmLabel="Obriši i istoriju?"
          hint="Briše naviku i istoriju zauvek, traži još jedan dodir"
          disabled={pending}
          onConfirm={() => run(() => deleteHabit(id), { onSuccess: () => showToast({ message: "Obrisano." }) })}
        />
      </div>
    </li>
  );
}
