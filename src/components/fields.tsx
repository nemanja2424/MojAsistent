"use client";

import { X } from "lucide-react";
import { useId, useState } from "react";
import type { Time } from "@/lib/day";
import type { Area } from "@/lib/types";
import styles from "./ui.module.css";

/** Red sa ispisanom vrednošću. Preko njega je pravo polje, pa dodir otvara sistemski birač. */
export function DateField({
  label,
  name = label,
  value,
  display,
  isRequired = false,
  onChange,
}: {
  label: string;
  /** Puno ime za čitač ekrana, kad ista oznaka stoji na dva mesta. */
  name?: string;
  value: string | null;
  display: string;
  /** Može samo da se promeni, a ne i da se ukloni. */
  isRequired?: boolean;
  onChange: (value: string | null) => void;
}) {
  return (
    <div className={styles.picker}>
      <div className={styles.pickerTarget}>
        <span className={styles.pickerLabel} aria-hidden="true">
          {label}
        </span>
        <span className={value ? undefined : styles.muted} aria-hidden="true">
          {display}
        </span>
        <input
          type="date"
          aria-label={name}
          required={isRequired}
          value={value ?? ""}
          min="2000-01-01"
          max="2100-12-31"
          onChange={(event) => onChange(event.target.value || null)}
          onClick={(event) => {
            try {
              event.currentTarget.showPicker();
            } catch {
              // Stariji pregledači otvaraju birač sami.
            }
          }}
        />
      </div>
      {value && !isRequired && (
        <button
          type="button"
          className={styles.iconButton}
          aria-label={`Ukloni: ${name}`}
          title={`Ukloni: ${name}`}
          onClick={() => onChange(null)}
        >
          <X size={20} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

const pad = (value: number) => String(value).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, hour) => pad(hour));
const MINUTES = Array.from({ length: 12 }, (_, index) => pad(index * 5));

/** "14:37", "14.37" i "1437" -> "14:37"; null ako vreme ne postoji. */
function readTime(text: string): Time | null {
  const match = /^(\d{1,2})(?:[:.\s]?(\d{2}))?h?$/.exec(text.trim());
  if (!match || Number(match[1]) > 23 || Number(match[2] ?? 0) > 59) return null;
  return `${pad(Number(match[1]))}:${match[2] ?? "00"}`;
}

/** Uvek 24 sata. Sistemski birač bi pratio jezik pregledača, pa bi negde prikazao AM/PM. */
export function TimeField({
  label,
  name = label,
  value,
  empty,
  isRequired = false,
  onChange,
}: {
  label: string;
  name?: string;
  value: Time | null;
  /** Tekst kad vreme nije izabrano */
  empty: string;
  isRequired?: boolean;
  onChange: (value: Time | null) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [exact, setExact] = useState("");
  const [isInvalid, setIsInvalid] = useState(false);
  const [hour, minute] = value?.split(":") ?? [null, null];

  const readExact = () => {
    if (!exact.trim()) return setIsInvalid(false);
    const time = readTime(exact);
    setIsInvalid(time === null);
    if (time === null) return;
    onChange(time);
    setExact("");
    setOpen(false);
  };

  return (
    <div>
      <div className={styles.picker}>
        <button
          type="button"
          className={styles.timeButton}
          aria-label={name === label ? undefined : `${name}: ${value ?? empty}`}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <span className={styles.pickerLabel}>{label}</span>
          <span className={value ? undefined : styles.muted}>{value ?? empty}</span>
        </button>
        {value && !isRequired && (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={`Ukloni: ${name}`}
            title={`Ukloni: ${name}`}
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && (
        <div id={id} className={styles.timePanel}>
          <p id={`${id}-hours`}>Sat</p>
          <div className={styles.timeGrid} role="group" aria-labelledby={`${id}-hours`}>
            {HOURS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === hour}
                aria-label={`${option} h`}
                onClick={() => onChange(`${option}:${minute ?? "00"}`)}
              >
                {option}
              </button>
            ))}
          </div>
          <p id={`${id}-minutes`}>Minuti</p>
          <div className={styles.timeGrid} role="group" aria-labelledby={`${id}-minutes`}>
            {MINUTES.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === minute}
                aria-label={`${option} minuta`}
                disabled={hour === null}
                onClick={() => {
                  onChange(`${hour}:${option}`);
                  setOpen(false);
                }}
              >
                {option}
              </button>
            ))}
          </div>
          <input
            className={styles.input}
            aria-label={`${name}, tačno u minut`}
            aria-invalid={isInvalid || undefined}
            placeholder="Ili upiši tačno, npr. 14:37"
            autoComplete="off"
            maxLength={6}
            value={exact}
            onChange={(event) => {
              setExact(event.target.value);
              setIsInvalid(false);
            }}
            onBlur={readExact}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault(); // inače bi Enter sačuvao celu obavezu
              readExact();
            }}
          />
          {isInvalid && (
            <p role="alert" className={styles.error}>
              Upiši vreme od 00:00 do 23:59.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function AreaField({
  areas,
  value,
  onChange,
}: {
  areas: Area[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  return (
    <div className={styles.picker}>
      <label htmlFor={id} className={styles.pickerLabel}>
        Oblast
      </label>
      <select id={id} value={value ?? ""} onChange={(event) => onChange(event.target.value || null)}>
        <option value="">Bez oblasti</option>
        {areas
          .filter((area) => !area.archived || area.id === value)
          .map((area) => (
            <option key={area.id} value={area.id}>
              {area.name}
            </option>
          ))}
      </select>
    </div>
  );
}

export function SelectField<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className={styles.picker}>
      <label htmlFor={id} className={styles.pickerLabel}>
        {label}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.segmented}>
      <legend className={styles.srOnly}>{label}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Red sa prekidačem. */
export function ToggleField({
  label,
  text,
  hint,
  isOn,
  onChange,
}: {
  label: string;
  /** Šta sada važi. */
  text: string;
  hint: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}) {
  return (
    <label className={`${styles.picker} ${styles.toggle}`} title={hint}>
      <span className={styles.pickerLabel}>{label}</span>
      <span className={isOn ? undefined : styles.muted}>{text}</span>
      <input type="checkbox" role="switch" checked={isOn} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

/** Prvi dodir traži potvrdu, drugi izvršava. */
export function ConfirmButton({
  label,
  confirmLabel,
  hint,
  disabled,
  onConfirm,
}: {
  label: string;
  confirmLabel: string;
  hint: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <button
      type="button"
      className={`button secondary ${styles.danger}`}
      title={hint}
      disabled={disabled}
      onBlur={() => setAsking(false)}
      onClick={() => {
        if (asking) onConfirm();
        setAsking(!asking);
      }}
    >
      {asking ? confirmLabel : label}
    </button>
  );
}
