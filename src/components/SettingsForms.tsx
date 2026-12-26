"use client";

import { ChevronRight, Lock, Plus, Users } from "lucide-react";
import { useState } from "react";
import { createArea, renameArea, setAreaArchived, setDayEnd, shareArea, unshareArea } from "@/actions/settings";
import type { ActionResult, Area } from "@/lib/types";
import { MAX_NAME } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import settings from "./settings.module.css";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

/** Čuva se čim se izabere. */
export function DayEndForm() {
  const { dayEndsAt, showToast } = useApp();
  const { pending, run } = useAction();
  const options = Array.from({ length: 9 }, (_, hour) => `0${hour}:00`);
  if (!options.includes(dayEndsAt)) options.push(dayEndsAt);

  return (
    <select
      className={styles.input}
      aria-labelledby="day-end-title"
      aria-describedby="day-end-text"
      value={dayEndsAt}
      disabled={pending}
      onChange={(event) => {
        const time = event.target.value;
        run(() => setDayEnd(time), {
          onSuccess: () => showToast({ message: `Dan se završava u ${time}.`, undo: () => setDayEnd(dayEndsAt) }),
        });
      }}
    >
      {options.sort().map((option) => (
        <option key={option}>{option}</option>
      ))}
    </select>
  );
}

/** Izmena oblasti, ili nova oblast kad `area` nije zadata. */
function AreaSheet({ area, onClose }: { area?: Area; onClose: () => void }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const [name, setName] = useState(area?.name ?? "");
  const [isPrivate, setIsPrivate] = useState(area?.isPrivate ?? false);
  const [error, setError] = useState("");
  const isRenamed = name.trim() !== (area?.name ?? "");
  const isMoved = area !== undefined && isPrivate !== area.isPrivate;

  const save = async (): Promise<ActionResult> => {
    if (!area) return createArea(name, isPrivate);
    if (isRenamed) {
      const result = await renameArea(area.id, name);
      if (result.error) return result;
    }
    if (isMoved) return isPrivate ? unshareArea(area.id) : shareArea(area.id);
    return {};
  };

  return (
    <Sheet title={area ? "Oblast" : "Nova oblast"} isDirty={isRenamed || isMoved} onClose={onClose}>
      <form
        noValidate
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          run(save, {
            onError: setError,
            onSuccess: () => {
              onClose();
              showToast({ message: `${area ? "Sačuvano" : "Dodato"}: ${name.trim()}` });
            },
          });
        }}
      >
        <div className={styles.field}>
          <label htmlFor="area-name">Naziv</label>
          <input
            id="area-name"
            data-autofocus={area ? undefined : true}
            className={styles.input}
            aria-describedby="area-error"
            aria-invalid={error ? true : undefined}
            value={name}
            maxLength={MAX_NAME}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <label className={styles.checkLabel}>
          Privatna, vidim je samo ja
          <input type="checkbox" role="switch" checked={isPrivate} onChange={(event) => setIsPrivate(event.target.checked)} />
        </label>
        {area && (
          <button
            type="button"
            className="button secondary"
            title="Više se ne nudi, a možeš da je vratiš"
            disabled={pending}
            onClick={() =>
              run(() => setAreaArchived(area.id, true), {
                onError: setError,
                onSuccess: () => {
                  onClose();
                  showToast({ message: `Arhivirano: ${area.name}`, undo: () => setAreaArchived(area.id, false) });
                },
              })
            }
          >
            Arhiviraj oblast
          </button>
        )}
        <div className={styles.saveBar}>
          <p id="area-error" role="alert" className={styles.error}>
            {error}
          </p>
          <button type="submit" className="button" disabled={pending}>
            {pending ? "Čuvam…" : "Sačuvaj"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

export function AreaRow({ area }: { area: Area }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className={styles.item}>
      <button
        type="button"
        className={settings.area}
        title="Otvori i izmeni"
        aria-haspopup="dialog"
        onClick={() => setEditing(true)}
      >
        <span>{area.name}</span>
        <span>
          {area.isPrivate ? <Lock size={16} aria-hidden="true" /> : <Users size={16} aria-hidden="true" />}
          {area.isPrivate ? "Privatna" : "Zajednička"}
        </span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
      {editing && <AreaSheet area={area} onClose={() => setEditing(false)} />}
    </li>
  );
}

export function ArchivedAreaRow({ area }: { area: Area }) {
  const { pending, run } = useAction();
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

export function AddArea() {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <button
        id="nova-oblast"
        type="button"
        className={`button secondary ${settings.wide}`}
        aria-haspopup="dialog"
        onClick={() => setAdding(true)}
      >
        <Plus size={20} aria-hidden="true" />
        Dodaj oblast
      </button>
      {adding && <AreaSheet onClose={() => setAdding(false)} />}
    </>
  );
}
