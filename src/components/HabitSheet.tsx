"use client";

import { useId, useState } from "react";
import { createHabit, setHabitArchived, updateHabit } from "@/actions/habits";
import type { Habit, HabitInput } from "@/lib/types";
import { MAX_NAME } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import { AreaField, Segmented } from "./fields";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

const SCHEDULES = [
  { value: "daily", label: "Svaki dan" },
  { value: "weekdays", label: "Određeni dani" },
  { value: "weekly_count", label: "X puta nedeljno" },
] as const;

const WEEKDAYS = [
  ["Pon", "ponedeljak"], ["Uto", "utorak"], ["Sre", "sreda"], ["Čet", "četvrtak"],
  ["Pet", "petak"], ["Sub", "subota"], ["Ned", "nedelja"],
];

export function HabitSheet({
  habit,
  suggestedName = "",
  onClose,
}: {
  /** Bez ovoga se pravi nova navika. */
  habit?: Habit;
  suggestedName?: string;
  onClose: () => void;
}) {
  const { areas, showToast } = useApp();
  const { pending, run } = useAction();
  const id = useId();
  const [draft, setDraft] = useState({
    name: habit?.name ?? suggestedName,
    areaId: habit?.areaId ?? null,
    schedule: habit?.schedule ?? "weekly_count",
    weekdays: habit?.weekdays ?? [],
    weeklyTarget: habit?.weeklyTarget ?? 3,
  });
  const [original] = useState(draft);
  const [error, setError] = useState("");
  const isDirty = JSON.stringify(draft) !== JSON.stringify(original);

  const save = () => {
    const input: HabitInput = {
      ...draft,
      weekdays: draft.schedule === "weekdays" ? draft.weekdays : null,
      weeklyTarget: draft.schedule === "weekly_count" ? draft.weeklyTarget : null,
    };
    setError("");
    run(() => (habit ? updateHabit(habit.id, input) : createHabit(input)), {
      onError: setError,
      onSuccess: () => {
        showToast({ message: habit ? "Sačuvano." : `Dodata navika: ${draft.name.trim()}` });
        onClose();
      },
    });
  };

  return (
    <Sheet title={habit ? "Navika" : "Nova navika"} isDirty={isDirty} onClose={onClose}>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save();
        }}
      >
        <div className={styles.field}>
          <label htmlFor={`${id}-name`}>Naziv</label>
          <input
            id={`${id}-name`}
            data-autofocus={habit || suggestedName ? undefined : true}
            className={styles.input}
            value={draft.name}
            maxLength={MAX_NAME}
            autoComplete="off"
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </div>

        <Segmented
          label="Koliko često"
          options={[...SCHEDULES]}
          value={draft.schedule}
          onChange={(schedule) => setDraft({ ...draft, schedule })}
        />
        {draft.schedule === "weekdays" && (
          <div className={styles.sevenChips} role="group" aria-label="Dani">
            {WEEKDAYS.map(([short, full], index) => {
              const day = index + 1;
              const isSelected = draft.weekdays.includes(day);
              return (
                <button
                  key={full}
                  type="button"
                  className={styles.chip}
                  aria-pressed={isSelected}
                  aria-label={full}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      weekdays: isSelected
                        ? draft.weekdays.filter((other) => other !== day)
                        : [...draft.weekdays, day].sort(),
                    })
                  }
                >
                  {short}
                </button>
              );
            })}
          </div>
        )}
        {draft.schedule === "weekly_count" && (
          <div className={styles.sevenChips} role="group" aria-label="Koliko puta nedeljno">
            {[1, 2, 3, 4, 5, 6, 7].map((count) => (
              <button
                key={count}
                type="button"
                className={styles.chip}
                aria-pressed={draft.weeklyTarget === count}
                aria-label={`${count} puta nedeljno`}
                onClick={() => setDraft({ ...draft, weeklyTarget: count })}
              >
                {count}
              </button>
            ))}
          </div>
        )}

        <div className={styles.pickers}>
          <AreaField areas={areas} value={draft.areaId} onChange={(areaId) => setDraft({ ...draft, areaId })} />
        </div>
        <p role="alert" className={styles.error}>
          {error}
        </p>
        {(!habit || isDirty) && (
          <div className={styles.saveBar}>
            <button type="submit" className="button" disabled={pending}>
              {pending ? "Čuvam…" : "Sačuvaj"}
            </button>
          </div>
        )}
        {habit && (
          <button
            type="button"
            className="button secondary"
            title="Sklanja naviku, a možeš da je vratiš"
            disabled={pending || isDirty}
            onClick={() =>
              run(() => setHabitArchived(habit.id, true), {
                onError: setError,
                onSuccess: () => {
                  showToast({ message: `Arhivirano: ${habit.name}`, undo: () => setHabitArchived(habit.id, false) });
                  onClose();
                },
              })
            }
          >
            Arhiviraj (istorija ostaje)
          </button>
        )}
      </form>
    </Sheet>
  );
}
