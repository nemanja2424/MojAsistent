"use client";

import { X } from "lucide-react";
import { useId, useState } from "react";
import type { Area } from "@/lib/types";
import styles from "./ui.module.css";

/** Red sa ispisanom vrednošću. Preko njega je pravo polje, pa dodir otvara sistemski birač. */
export function PickerField({
  label,
  type,
  value,
  display,
  onChange,
}: {
  label: string;
  type: "date" | "time";
  value: string | null;
  display: string;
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
          type={type}
          aria-label={label}
          value={value ?? ""}
          min={type === "date" ? "2000-01-01" : undefined}
          max={type === "date" ? "2100-12-31" : undefined}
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
      {value && (
        <button type="button" className={styles.iconButton} aria-label={`Ukloni: ${label}`} onClick={() => onChange(null)}>
          <X size={20} aria-hidden="true" />
        </button>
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

/** Prvi dodir traži potvrdu, drugi izvršava. */
export function ConfirmButton({
  label,
  confirmLabel,
  disabled,
  onConfirm,
}: {
  label: string;
  confirmLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <button
      type="button"
      className={`button secondary ${styles.danger}`}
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
