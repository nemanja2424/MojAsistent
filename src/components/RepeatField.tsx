"use client";

import { useId } from "react";
import { formatDay, type Day } from "@/lib/day";
import { describeRule, toRule, type RepeatChoice, type RepeatKind } from "@/lib/repeat";
import { useApp } from "./AppProvider";
import { DateField } from "./fields";
import styles from "./ui.module.css";

const DAYS = [
  ["Pon", "ponedeljak"], ["Uto", "utorak"], ["Sre", "sreda"], ["Čet", "četvrtak"],
  ["Pet", "petak"], ["Sub", "subota"], ["Ned", "nedelja"],
];

export function RepeatField({
  value,
  firstDay,
  onChange,
}: {
  value: RepeatChoice | null;
  /** Dan prvog termina; po njemu se nudi „Svake srede“ i „Svakog 15. u mesecu“. */
  firstDay: Day;
  onChange: (value: RepeatChoice | null) => void;
}) {
  const { today } = useApp();
  const id = useId();
  const base: RepeatChoice = value ?? { kind: "weekly", days: [], monthDay: null, endsOn: null };
  const nameOf = (kind: RepeatKind) => describeRule({ ...toRule({ ...base, kind }, firstDay), endsOn: null }, today);

  return (
    <div className={styles.field}>
      <div className={styles.pickers}>
        <div className={styles.picker}>
          <label htmlFor={id} className={`${styles.pickerLabel} ${styles.wideLabel}`}>
            Ponavljanje
          </label>
          <select
            id={id}
            value={value?.kind ?? ""}
            onChange={(event) => {
              const kind = event.target.value as RepeatKind | "";
              if (!kind) return onChange(null);
              const days = base.days.length > 0 ? base.days : (toRule({ ...base, kind: "weekly" }, firstDay).weekdays ?? []);
              onChange({ ...base, kind, days });
            }}
          >
            <option value="">Ne ponavlja se</option>
            <option value="daily">Svakog dana</option>
            <option value="workdays">Radnim danima</option>
            <option value="weekly">{nameOf("weekly")}</option>
            <option value="monthly">{nameOf("monthly")}</option>
            <option value="days">Određenih dana u nedelji</option>
          </select>
        </div>
        {value && (
          <DateField
            label="Do"
            value={value.endsOn}
            display={value.endsOn ? formatDay(value.endsOn, today) : "Bez kraja"}
            onChange={(endsOn) => onChange({ ...value, endsOn })}
          />
        )}
      </div>
      {value?.kind === "days" && (
        <div className={styles.sevenChips} role="group" aria-label="Dani ponavljanja">
          {DAYS.map(([short, full], index) => {
            const day = index + 1;
            const isOn = value.days.includes(day);
            return (
              <button
                key={full}
                type="button"
                className={styles.chip}
                aria-pressed={isOn}
                aria-label={full}
                onClick={() =>
                  onChange({
                    ...value,
                    days: isOn ? value.days.filter((other) => other !== day) : [...value.days, day].sort(),
                  })
                }
              >
                {short}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
