"use client";

import { Check } from "lucide-react";
import { useOptimistic } from "react";
import { setHabitDone } from "@/actions/habits";
import type { Day } from "@/lib/day";
import { describeSchedule, formatProgress, weekProgress } from "@/lib/habit-schedule";
import { habitTarget } from "@/lib/speech";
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

/** Red sa navikom: jedan dodir štiklira, drugi poništava. Bez `day` važi za danas. */
export function HabitCheck({ habit: saved, day: past }: { habit: Habit; day?: Day }) {
  const { today } = useApp();
  const day = past ?? today;
  const { habit, pending, toggle } = useHabitDays(saved);
  const isDone = habit.days.includes(day);

  return (
    <li id={habitTarget(habit.id)} className={styles.item}>
      <button
        type="button"
        role="checkbox"
        aria-checked={isDone}
        className={`${styles.row} ${styles.habitRow}`}
        title={isDone ? "Poništi za ovaj dan" : "Označi kao urađeno"}
        disabled={pending}
        onClick={() => toggle(day)}
      >
        <span className={styles.check} aria-hidden="true">
          <span>{isDone && <Check size={18} strokeWidth={3} />}</span>
        </span>
        <span className={styles.rowMain}>
          <span className={isDone ? `${styles.rowTitle} ${styles.closed}` : styles.rowTitle}>{habit.name}</span>
          <span className={styles.meta}>{past ? describeSchedule(habit) : formatProgress(weekProgress(habit, today))}</span>
        </span>
      </button>
    </li>
  );
}
