"use client";

import { Check } from "lucide-react";
import { useOptimistic } from "react";
import { setHabitDone } from "@/actions/habits";
import { formatProgress, weekProgress } from "@/lib/habit-schedule";
import type { Habit } from "@/lib/types";
import { useAction, useApp } from "./AppProvider";
import styles from "./ui.module.css";

/** Dani navike, sa izmenom koja se vidi odmah. */
export function useHabitDays(habit: Habit) {
  const { pending, run } = useAction();
  const [days, setDay] = useOptimistic(habit.days, (current, { day, isDone }: { day: string; isDone: boolean }) =>
    isDone ? [...current.filter((other) => other !== day), day] : current.filter((other) => other !== day),
  );
  const toggle = (day: string) => {
    const isDone = !days.includes(day);
    run(() => setHabitDone(habit.id, day, isDone), { optimistic: () => setDay({ day, isDone }) });
  };
  return { habit: { ...habit, days }, pending, toggle };
}

/** Red na ekranu Danas: jedan dodir štiklira, drugi poništava. */
export function HabitCheck({ habit: saved }: { habit: Habit }) {
  const { today } = useApp();
  const { habit, pending, toggle } = useHabitDays(saved);
  const isDone = habit.days.includes(today);

  return (
    <li className={styles.item}>
      <button
        type="button"
        role="checkbox"
        aria-checked={isDone}
        className={`${styles.row} ${styles.habitRow}`}
        title={isDone ? "Poništi za danas" : "Označi kao urađeno danas"}
        disabled={pending}
        onClick={() => toggle(today)}
      >
        <span className={styles.check} aria-hidden="true">
          <span>{isDone && <Check size={18} strokeWidth={3} />}</span>
        </span>
        <span className={styles.rowMain}>
          <span className={isDone ? `${styles.rowTitle} ${styles.closed}` : styles.rowTitle}>{habit.name}</span>
          <span className={styles.meta}>{formatProgress(weekProgress(habit, today))}</span>
        </span>
      </button>
    </li>
  );
}
