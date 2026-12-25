"use client";

import { addDays, calendarDate, formatDay } from "@/lib/day";
import type { ItemInput } from "@/lib/types";
import { useApp } from "./AppProvider";
import { AreaField, DateField, SelectField, TimeField } from "./fields";
import styles from "./ui.module.css";

export type ItemDetails = Omit<ItemInput, "title" | "note">;

const KINDS = [
  { value: "task", label: "Zadatak" },
  { value: "decision", label: "Odluka" },
] as const;

/** Vreme ne može bez datuma, a kraj ne može bez početka. */
export function normalizeDetails<T extends ItemDetails>(details: T): T {
  const dueTime = details.dueDate ? details.dueTime : null;
  return { ...details, dueTime, endTime: dueTime ? details.endTime : null };
}

export function ItemFields({
  value,
  onChange,
  withDate = true,
  canSetPrivate = true,
}: {
  value: ItemDetails;
  onChange: (value: ItemDetails) => void;
  /** false kad je dan već izabran na drugom mestu */
  withDate?: boolean;
  /** Samo onaj ko je dodao stavku bira da li je privatna. */
  canSetPrivate?: boolean;
}) {
  const { today, dayEndsAt, areas, others } = useApp();
  const change = (patch: Partial<ItemDetails>) => onChange(normalizeDetails({ ...value, ...patch }));
  const dateOf = (offset: number) => calendarDate(addDays(today, offset), value.dueTime, dayEndsAt);

  return (
    <div className={styles.fields}>
      {withDate && <div className={styles.chips} role="group" aria-label="Brzi izbor datuma">
        {[
          { label: "Danas", offset: 0 },
          { label: "Sutra", offset: 1 },
          { label: "Za 7 dana", offset: 7 },
        ].map(({ label, offset }) => (
          <button
            key={label}
            type="button"
            className={styles.chip}
            aria-pressed={value.dueDate === dateOf(offset)}
            onClick={() => change({ dueDate: dateOf(offset) })}
          >
            {label}
          </button>
        ))}
      </div>}
      <div className={styles.pickers}>
        {withDate && <DateField
          label="Datum"
          value={value.dueDate}
          display={value.dueDate ? formatDay(value.dueDate, today) : "Bez datuma"}
          onChange={(dueDate) => change({ dueDate })}
        />}
        <TimeField
          label="Vreme"
          value={value.dueTime}
          empty="Bez vremena"
          onChange={(dueTime) =>
            change({
              dueTime,
              dueDate: value.dueDate ?? (dueTime ? calendarDate(today, dueTime, dayEndsAt) : null),
            })
          }
        />
        {value.dueTime && (
          <TimeField
            label="Do"
            value={value.endTime}
            empty="Bez kraja"
            onChange={(endTime) => change({ endTime })}
          />
        )}
        <AreaField areas={areas} value={value.areaId} onChange={(areaId) => change({ areaId })} />
        <SelectField label="Vrsta" options={[...KINDS]} value={value.kind} onChange={(kind) => change({ kind })} />
        {canSetPrivate && (
          <label className={`${styles.picker} ${styles.toggle}`} title="Privatnu stavku vidiš samo ti">
            <span className={styles.pickerLabel}>Privatno</span>
            <span className={value.isPrivate ? undefined : styles.muted}>
              {value.isPrivate ? "Vidiš samo ti" : `${others.length > 1 ? "Vide" : "Vidi"} i ${others.length > 0 ? others.join(" i ") : "partner, kad dobije nalog"}`}
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={value.isPrivate}
              onChange={(event) => change({ isPrivate: event.target.checked })}
            />
          </label>
        )}
      </div>
    </div>
  );
}
