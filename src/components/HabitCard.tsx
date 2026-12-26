"use client";

import { Check, Pencil } from "lucide-react";
import { useState } from "react";
import { addDays, formatDay, shortMonth, startOfWeek, type Day } from "@/lib/day";
import { describeSchedule, formatProgress, HISTORY_WEEKS, historyStart, isPlanned, weekProgress } from "@/lib/habit-schedule";
import { habitTarget } from "@/lib/speech";
import type { Habit } from "@/lib/types";
import { useApp } from "./AppProvider";
import { useHabitDays } from "./HabitCheck";
import { HabitSheet } from "./HabitSheet";
import styles from "./habits.module.css";
import ui from "./ui.module.css";

const DAY_LETTERS = ["P", "U", "S", "Č", "P", "S", "N"];

const times = (count: number) => (count % 10 === 1 && count % 100 !== 11 ? `${count} put` : `${count} puta`);

/** Ime meseca stoji iznad nedelje u kojoj mesec počinje, a iznad prve samo ako do sledećeg ima mesta. */
function monthLabels(firstDay: Day): { column: number; name: string }[] {
  const starts = Array.from({ length: HISTORY_WEEKS }, (_, index) => ({ column: index + 1, sunday: addDays(firstDay, index * 7 + 6) }))
    .filter(({ sunday }) => Number(sunday.slice(8)) <= 7);
  const labels = starts.map(({ column, sunday }) => ({ column, name: shortMonth(sunday) }));
  return labels[0]?.column > 3 ? [{ column: 1, name: shortMonth(firstDay) }, ...labels] : labels;
}

export function HabitCard({ habit: saved }: { habit: Habit }) {
  const { today } = useApp();
  const { habit, pending, toggle } = useHabitDays(saved);
  const [editing, setEditing] = useState(false);

  const monday = startOfWeek(today);
  const firstDay = historyStart(today);
  const history = Array.from({ length: HISTORY_WEEKS * 7 }, (_, index) => addDays(firstDay, index));
  const total = times(habit.days.length);

  return (
    <li id={habitTarget(habit.id)} className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <h2>{habit.name}</h2>
          <p className={ui.meta}>{[describeSchedule(habit), habit.areaName].filter(Boolean).join(" · ")}</p>
        </div>
        <button
          type="button"
          className={ui.iconButton}
          aria-label={`Izmeni naviku: ${habit.name}`}
          title="Izmeni ili arhiviraj naviku"
          aria-haspopup="dialog"
          onClick={() => setEditing(true)}
        >
          <Pencil size={20} aria-hidden="true" />
        </button>
      </div>

      <p className={styles.progress}>{formatProgress(weekProgress(habit, today))}</p>
      <div className={styles.week} role="group" aria-label="Ova nedelja">
        {DAY_LETTERS.map((letter, index) => {
          const day = addDays(monday, index);
          const isDone = habit.days.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={isDone}
              aria-label={formatDay(day, today)}
              title={`${formatDay(day, today)}${isDone ? ": urađeno" : ""}`}
              aria-current={day === today ? "date" : undefined}
              disabled={pending || day > today || (day < habit.startedOn && !isDone)}
              onClick={() => toggle(day)}
            >
              <span>{letter}</span>
              <span className={styles.dayMark}>
                {isDone ? <Check size={18} strokeWidth={3} aria-hidden="true" /> : Number(day.slice(8))}
              </span>
            </button>
          );
        })}
      </div>

      <div className={styles.history}>
        <p aria-hidden="true">
          <strong>{total}</strong> za pola godine
        </p>
        <div className={styles.months} aria-hidden="true">
          {monthLabels(firstDay).map(({ column, name }) => (
            <span key={column} style={column > HISTORY_WEEKS - 2 ? { gridColumn: "-4 / -1", textAlign: "right" } : { gridColumn: `${column} / span 3` }}>
              {name}
            </span>
          ))}
        </div>
        <div className={styles.grid} role="img" aria-label={`Poslednjih pola godine: ${total}`}>
          {history.map((day) => (
            <span
              key={day}
              data-state={
                habit.days.includes(day) ? "done" : day > today || !isPlanned(habit, day) ? "outside" : "missed"
              }
            />
          ))}
        </div>
      </div>

      {editing && <HabitSheet habit={saved} onClose={() => setEditing(false)} />}
    </li>
  );
}
