"use client";

import { Archive, Lock, Users } from "lucide-react";
import { useId, useState } from "react";
import { createArea, renameArea, setAreaArchived, setDayEnd, shareArea, unshareArea } from "@/actions/settings";
import type { Area } from "@/lib/types";
import { MAX_NAME } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import styles from "./ui.module.css";

export function DayEndForm() {
  const { dayEndsAt, showToast } = useApp();
  const { pending, run } = useAction();
  const [time, setTime] = useState(dayEndsAt);
  const options = Array.from({ length: 9 }, (_, hour) => `0${hour}:00`);
  if (!options.includes(dayEndsAt)) options.push(dayEndsAt);

  return (
    <form
      className={styles.inlineForm}
      onSubmit={(event) => {
        event.preventDefault();
        run(() => setDayEnd(time), { onSuccess: () => showToast({ message: `Dan se završava u ${time}.` }) });
      }}
    >
      <select
        className={styles.input}
        aria-labelledby="day-end-title"
        value={time}
        onChange={(event) => setTime(event.target.value)}
      >
        {options.sort().map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <button type="submit" className="button secondary" disabled={pending || time === dayEndsAt}>
        Sačuvaj
      </button>
    </form>
  );
}

export function AreaRow({ area }: { area: Area }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const [name, setName] = useState(area.name);
  const isDirty = name.trim() !== area.name;

  if (area.archived) {
    return (
      <li className={`${styles.item} ${styles.archived}`}>
        <span>{area.name}</span>
        <button
          type="button"
          className="button secondary"
          title="Vrati među aktivne oblasti"
          disabled={pending}
          onClick={() => run(() => setAreaArchived(area.id, false))}
        >
          Vrati
        </button>
      </li>
    );
  }

  return (
    <li className={styles.item}>
      <form
        className={styles.areaRow}
        onSubmit={(event) => {
          event.preventDefault();
          if (isDirty) run(() => renameArea(area.id, name), { onSuccess: () => showToast({ message: "Sačuvano." }) });
        }}
      >
        <input
          aria-label={`Naziv oblasti ${area.name}`}
          value={name}
          maxLength={MAX_NAME}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
        {!isDirty && (
          <button
            type="button"
            className={styles.shareButton}
            aria-label={`${area.name}: ${area.isPrivate ? "privatna, podeli" : "zajednička, učini privatnom"}`}
            title={area.isPrivate ? "Vidiš je samo ti. Dodirni da bude zajednička." : "Vide je svi nalozi. Dodirni da bude privatna."}
            disabled={pending}
            onClick={() =>
              run(() => (area.isPrivate ? shareArea(area.id) : unshareArea(area.id)), {
                onSuccess: () =>
                  showToast({ message: area.isPrivate ? `Sada je zajednička: ${area.name}` : `Sada je privatna: ${area.name}` }),
              })
            }
          >
            {area.isPrivate ? <Lock size={16} aria-hidden="true" /> : <Users size={16} aria-hidden="true" />}
            {area.isPrivate ? "Privatna" : "Zajednička"}
          </button>
        )}
        {isDirty ? (
          <button type="submit" className={styles.textButton} disabled={pending}>
            Sačuvaj
          </button>
        ) : (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={`Arhiviraj oblast ${area.name}`}
            title="Arhiviraj: više se ne nudi, a možeš da je vratiš"
            disabled={pending}
            onClick={() =>
              run(() => setAreaArchived(area.id, true), {
                onSuccess: () =>
                  showToast({ message: `Arhivirano: ${area.name}`, undo: () => setAreaArchived(area.id, false) }),
              })
            }
          >
            <Archive size={20} aria-hidden="true" />
          </button>
        )}
      </form>
    </li>
  );
}

export function AddArea() {
  const { pending, run } = useAction();
  const id = useId();
  const [name, setName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setError("");
        run(() => createArea(name, isPrivate), { onError: setError, onSuccess: () => setName("") });
      }}
    >
      <div className={styles.inlineForm}>
        <input
          className={styles.input}
          aria-label="Nova oblast"
          aria-describedby={id}
          aria-invalid={error ? true : undefined}
          placeholder="Nova oblast"
          value={name}
          maxLength={MAX_NAME}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="button secondary" disabled={pending}>
          Dodaj
        </button>
      </div>
      <label className={styles.checkLabel}>
        <input type="checkbox" checked={isPrivate} onChange={(event) => setIsPrivate(event.target.checked)} />
        Privatna, vidim je samo ja
      </label>
      <p id={id} role="alert" className={styles.error}>
        {error}
      </p>
    </form>
  );
}
