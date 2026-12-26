"use client";

import { addDays, weekday, type Day } from "@/lib/day";
import { formatDate, formatPercent, formatValue, type Board, type Gantt, type Goals, type Timeline } from "@/lib/visuals";
import { useApp } from "../../AppProvider";
import { RefText } from "../PlannerRefs";
import { SERIES_COLORS } from "./theme";
import styles from "./visuals.module.css";

export function GoalsCard({ goals }: { goals: Goals }) {
  return (
    <figure className={styles.card}>
      <figcaption className={styles.title}>{goals.title}</figcaption>
      <ul className={styles.goals}>
        {goals.items.map(({ label, current, target, unit, note }, index) => (
          <li key={index} data-done={current >= target || undefined}>
            <div>
              <span>
                <RefText text={label} isName />
              </span>
              <strong>{formatPercent(current / target)}</strong>
            </div>
            <progress max={target} value={Math.min(current, target)} aria-label={label} />
            <small>
              {formatValue(current)} od {formatValue(target, unit)}
              {note && ` · ${note}`}
            </small>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function BoardCard({ board }: { board: Board }) {
  return (
    <figure className={styles.card}>
      <figcaption className={styles.title}>{board.title}</figcaption>
      <div className={styles.board} tabIndex={0}>
        {board.columns.map(({ name, cards }, column) => (
          <section key={column}>
            <h4>
              {name}
              <span>{cards.length}</span>
            </h4>
            <ul>
              {cards.map(({ title, note, tag }, index) => (
                <li key={index}>
                  <RefText text={title} isName />
                  {note && <small>{note}</small>}
                  {tag && <i>{tag}</i>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </figure>
  );
}

const STATUS = { done: "završeno", current: "u toku", planned: "planirano" };

export function TimelineCard({ timeline }: { timeline: Timeline }) {
  return (
    <figure className={styles.card}>
      <figcaption className={styles.title}>{timeline.title}</figcaption>
      <ol className={styles.events}>
        {timeline.events.map(({ when, title, text, status }, index) => (
          <li key={index} data-status={status}>
            <span>
              {when}
              {status && ` · ${STATUS[status]}`}
            </span>
            <strong>
              <RefText text={title} isName />
            </strong>
            {text && <small>{text}</small>}
          </li>
        ))}
      </ol>
    </figure>
  );
}

const DAY = 86_400_000;
const daysBetween = (from: Day, to: Day) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const MAX_TICKS = 5;

/** Kratak plan ima oznake ponedeljkom, a duži prvog u mesecu; kad ih je previše, neke se preskaču. */
function getTicks(first: Day, length: number): { offset: number; label: string }[] {
  const days = Array.from({ length }, (_, offset) => ({ offset, day: addDays(first, offset) }));
  const isShort = length <= 62;
  const starts = days.filter(({ day }) => (isShort ? weekday(day) === 1 : day.endsWith("-01")));
  const step = Math.ceil(starts.length / MAX_TICKS);
  return starts
    .filter((_, index) => index % step === 0)
    .map(({ offset, day }) => {
      const [year, month, date] = day.split("-").map(Number);
      return { offset, label: isShort ? `${date}. ${month}.` : `${month}. ${year}.` };
    });
}

export function GanttCard({ gantt: { title, tasks } }: { gantt: Gantt }) {
  const { today } = useApp();
  const first = tasks.reduce((day, { start }) => (start < day ? start : day), tasks[0].start);
  const last = tasks.reduce((day, { end }) => (end > day ? end : day), tasks[0].end);
  const length = daysBetween(first, last) + 1;
  const place = (offset: number) => `${(offset / length) * 100}%`;
  const groups = [...new Set(tasks.map(({ group }) => group))];
  const named = groups.filter((group) => group !== undefined);
  return (
    <figure className={styles.card}>
      <figcaption className={styles.title}>{title}</figcaption>
      {named.length > 1 && (
        <ul className={styles.legend}>
          {named.map((group) => (
            <li key={group}>
              <i style={{ background: SERIES_COLORS[groups.indexOf(group)] }} />
              {group}
            </li>
          ))}
        </ul>
      )}
      <div className={styles.gantt}>
        <div className={styles.ticks} aria-hidden="true">
          {getTicks(first, length).map(({ offset, label }) => (
            <span key={offset} style={{ left: place(offset) }}>
              {/* Uz desnu ivicu natpis ne bi stao. */}
              {offset / length < 0.88 && label}
            </span>
          ))}
          {today >= first && today <= last && <span data-today="" title="Danas" style={{ left: place(daysBetween(first, today)) }} />}
        </div>
        <ul>
          {tasks.map(({ name, start, end, group }, index) => (
            <li key={index}>
              <div>
                <RefText text={name} isName />
                <small>{start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`}</small>
              </div>
              <i
                style={{
                  marginLeft: place(daysBetween(first, start)),
                  width: place(daysBetween(start, end) + 1),
                  background: SERIES_COLORS[groups.indexOf(group)],
                }}
              />
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
