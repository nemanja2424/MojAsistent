"use client";

import { useState } from "react";
import { addDays, calendarDate, formatDay, localNow } from "@/lib/day";
import { followDue, remindAt, resolveReminder, toLocalTime } from "@/lib/reminder";
import type { ItemInput } from "@/lib/types";
import { useApp } from "./AppProvider";
import { AreaField, DateField, SelectField, TimeField, ToggleField } from "./fields";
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
  const change = (patch: Partial<ItemDetails>) => {
    const next = normalizeDetails({ ...value, ...patch });
    const isMoved = next.dueDate !== value.dueDate || next.dueTime !== value.dueTime;
    onChange(isMoved ? { ...next, reminder: followDue(value.reminder, value, next) } : next);
  };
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
          <ToggleField
            label="Privatno"
            hint="Privatnu stavku vidiš samo ti"
            text={value.isPrivate ? "Vidiš samo ti" : `${others.length > 1 ? "Vide" : "Vidi"} i ${others.length > 0 ? others.join(" i ") : "partner, kad dobije nalog"}`}
            isOn={value.isPrivate}
            onChange={(isPrivate) => change({ isPrivate })}
          />
        )}
      </div>
      <ReminderFields value={value} withDate={withDate} onChange={(reminder) => change({ reminder })} />
    </div>
  );
}

/** Dok se ne izabere drugačije, podsetnik prati datum i vreme obaveze. */
function ReminderFields({ value, withDate, onChange }: { value: ItemDetails; withDate: boolean; onChange: (reminder: ItemDetails["reminder"]) => void }) {
  const { today, timezone } = useApp();
  const [now] = useState(() => toLocalTime(localNow(new Date(), timezone)));
  const { reminder } = value;
  const { day, time } = reminder ? resolveReminder(reminder, value) : { day: null, time: null };
  const at = remindAt(reminder, value);
  return (
    <div>
      <div className={`${styles.pickers} ${styles.widePickers}`}>
        <ToggleField
          label="Podsetnik"
          hint={value.isPrivate ? "Stiže samo tebi" : "Zajednička obaveza podseća sve"}
          text={reminder ? "Uključen" : "Isključen"}
          isOn={reminder !== null}
          onChange={(isOn) => onChange(isOn ? { day: null, time: null } : null)}
        />
        {reminder && withDate && (
          <DateField
            label="Datum"
            name="Datum podsetnika"
            isRequired
            value={day}
            display={day ? formatDay(day, today) : "Izaberi datum"}
            // Dan koji je isti kao kod obaveze dalje je prati.
            onChange={(next) => onChange({ ...reminder, day: next === value.dueDate ? null : next })}
          />
        )}
        {reminder && (
          <TimeField
            label="Vreme"
            name="Vreme podsetnika"
            isRequired
            value={time}
            empty="Izaberi vreme"
            onChange={(next) => onChange({ ...reminder, time: next === value.dueTime ? null : next })}
          />
        )}
      </div>
      {withDate && at && at <= now && <p className={styles.preview}>Ovo vreme je već prošlo, pa za ovaj datum podsetnik neće stići.</p>}
    </div>
  );
}
