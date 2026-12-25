import { addDays, type Day } from "@/lib/day";
import { weekProgress } from "@/lib/habit-schedule";
import type { Habit } from "@/lib/types";
import styles from "./plan.module.css";
import ui from "./ui.module.css";

/** Učinak jedne navike u nedelji koja počinje danom `monday`. */
export function HabitWeek({ habit, monday }: { habit: Habit; monday: Day }) {
  const { done, target } = weekProgress(habit, monday);
  return (
    <li className={`${ui.item} ${styles.habit}`}>
      <span>{habit.name}</span>
      <span className={styles.habitResult}>
        <span className={styles.dots} aria-hidden="true">
          {Array.from({ length: 7 }, (_, index) => (
            <span key={index} data-done={habit.days.includes(addDays(monday, index)) || undefined} />
          ))}
        </span>
        {target > 0 ? `${done} od ${target}` : done}
      </span>
    </li>
  );
}
