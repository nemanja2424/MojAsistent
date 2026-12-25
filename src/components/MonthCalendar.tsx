"use client";

import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { addDays, endOfMonth, formatDay, formatShortDay, weekday, type Day } from "@/lib/day";
import { itemDay, sortItems } from "@/lib/plan";
import type { Item } from "@/lib/types";
import { useApp } from "./AppProvider";
import { ItemRow } from "./ItemRow";
import styles from "./plan.module.css";
import { Section } from "./Section";
import ui from "./ui.module.css";

const SHORT_DAYS = ["Pon", "Uto", "Sre", "Čet", "Pet", "Sub", "Ned"];

/** Mesec sa brojem obaveza po danu, a ispod njega sve za izabrani dan. */
export function MonthCalendar({ firstDay, items }: { firstDay: Day; items: Item[] }) {
  const { today, dayEndsAt, startAdding } = useApp();
  const [selected, setSelected] = useState(today.slice(0, 7) === firstDay.slice(0, 7) ? today : firstDay);

  const days = Array.from({ length: Number(endOfMonth(firstDay).slice(8)) }, (_, index) => addDays(firstDay, index));
  const byDay = new Map<Day, Item[]>();
  for (const item of sortItems(items, dayEndsAt)) {
    const day = itemDay(item, dayEndsAt);
    if (day) byDay.set(day, [...(byDay.get(day) ?? []), item]);
  }
  const chosen = byDay.get(selected) ?? [];

  return (
    <>
      <div className={`${ui.calendar} ${styles.month}`} role="group" aria-label="Izaberi dan">
        {SHORT_DAYS.map((name) => (
          <span key={name} aria-hidden="true">
            {name}
          </span>
        ))}
        {Array.from({ length: weekday(firstDay) - 1 }, (_, index) => (
          <span key={index} aria-hidden="true" />
        ))}
        {days.map((day) => {
          const all = byDay.get(day) ?? [];
          const open = all.filter((item) => item.status === "open").length;
          const summary = `${formatDay(day, today)}${all.length > 0 ? `, otvoreno: ${open}, završeno: ${all.length - open}` : ""}`;
          return (
            <button
              key={day}
              type="button"
              aria-pressed={day === selected}
              aria-current={day === today ? "date" : undefined}
              aria-label={summary}
              title={summary}
              onClick={() => setSelected(day)}
            >
              {Number(day.slice(8))}
              <small>{open > 0 ? open : all.length > 0 && <Check size={14} strokeWidth={3} aria-hidden="true" />}</small>
            </button>
          );
        })}
      </div>

      {chosen.length > 0 ? (
        <Section title={formatDay(selected, today)} subtitle={selected === today ? "danas" : undefined}>
          {chosen.map((item) => (
            <ItemRow key={item.id} item={item} showKind />
          ))}
        </Section>
      ) : (
        <section className={ui.section}>
          <h2>{formatDay(selected, today)}</h2>
          <p className={ui.muted}>Nema obaveza za ovaj dan.</p>
        </section>
      )}
      {selected >= today && (
        <button
          type="button"
          className={`${ui.chip} ${styles.add}`}
          title="Otvara dodavanje sa ovim datumom"
          aria-haspopup="dialog"
          onClick={() => startAdding(selected)}
        >
          <Plus size={20} aria-hidden="true" />
          Dodaj za {formatShortDay(selected, today)}
        </button>
      )}
    </>
  );
}
