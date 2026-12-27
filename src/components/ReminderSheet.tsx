"use client";

import { useId, useState } from "react";
import { createReminder, deleteReminder, skipReminder, updateReminder } from "@/actions/reminders";
import { addDays, formatDay, localNow, type Day, type Time } from "@/lib/day";
import { parseQuickEntry } from "@/lib/quick-entry";
import { dayOf, formatReminder, planReminder, timeOf, toLocalTime, toRepeatChoice } from "@/lib/reminder";
import { describeRule, toRule, type RepeatChoice } from "@/lib/repeat";
import type { Reminder } from "@/lib/types";
import { MAX_NOTE, MAX_TITLE } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton, DateField, TimeField, ToggleField } from "./fields";
import { RepeatField } from "./RepeatField";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

/** Izabrano dodirom. Ima prednost nad onim što piše u tekstu, a kod sačuvanog podsetnika je sve ovde. */
type Chosen = { day?: Day | null; time?: Time | null; repeat?: RepeatChoice | null };

/** Samostalan podsetnik. Bez `reminder` se pravi nov. */
export function ReminderSheet({ reminder, text = "", onClose }: { reminder?: Reminder; text?: string; onClose: () => void }) {
  const { timezone, user, others, newItems, showToast } = useApp();
  const { pending, run } = useAction();
  const id = useId();
  const [moment] = useState(() => localNow(new Date(), timezone));
  // Kod podsetnika je dan pravi datum, i posle ponoći.
  const [today, now] = [moment.date, toLocalTime(moment)];
  const isOwner = !reminder || reminder.ownerId === user.id;

  const [original] = useState(() => ({
    title: reminder?.title ?? text,
    note: reminder?.note ?? "",
    isPrivate: reminder?.isPrivate ?? newItems.isPrivate,
    chosen: (reminder
      ? { day: dayOf(reminder.remindAt), time: timeOf(reminder.remindAt), repeat: reminder.repeat && toRepeatChoice(reminder.repeat) }
      : {}) as Chosen,
  }));
  const [draft, setDraft] = useState(original);
  const [error, setError] = useState("");
  const isDirty = JSON.stringify(draft) !== JSON.stringify(original);

  const { chosen } = draft;
  const read = reminder
    ? null
    : parseQuickEntry(draft.title, { today, now: moment, dayEndsAt: "00:00", areas: [], dates: chosen.day !== null, times: chosen.time !== null });
  const title = read ? read.title : draft.title.trim();
  const time = chosen.time !== undefined ? chosen.time : (read?.dueTime ?? null);
  const day = chosen.day !== undefined ? chosen.day : (read?.dueDate ?? null);
  const repeat = chosen.repeat !== undefined ? chosen.repeat : (read?.repeat ?? null);
  const rule = repeat && toRule(repeat, day ?? today);
  const plan = day && time && rule && rule.weekdays?.length !== 0 ? planReminder({ day, time, repeat: rule }, now) : null;

  const choose = (next: Chosen) => {
    setError("");
    setDraft({ ...draft, chosen: { ...chosen, ...next } });
  };
  // Novi datum određuje i dan ponavljanja, a bez datuma nema ponavljanja.
  const chooseDay = (next: Day | null) => choose({ day: next, ...(repeat && { repeat: next ? { ...repeat, monthDay: null } : null }) });
  const chooseTime = (next: Time | null) =>
    choose({ time: next, ...(next && !day && { day: `${today}T${next}` > now ? today : addDays(today, 1) }) });

  const finish = (message: string) => ({
    onError: setError,
    onSuccess: () => {
      showToast({ message });
      onClose();
    },
  });

  const save = () => {
    if (!title) return setError("Upiši na šta da te podseti.");
    setError("");
    const input = { title, note: draft.note, day, time, repeat: rule, isPrivate: draft.isPrivate };
    const when = rule ? describeRule(rule, today) : day && time ? formatReminder(`${day}T${time}`, now) : "";
    run(() => (reminder ? updateReminder(reminder.id, input) : createReminder(input)), finish(reminder ? "Sačuvano." : `Dodat podsetnik: ${title} (${when})`));
  };

  return (
    <Sheet title={reminder ? "Podsetnik" : "Nov podsetnik"} isDirty={isDirty} onClose={onClose}>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save();
        }}
      >
        <div>
          <input
            data-autofocus={reminder ? undefined : true}
            className={styles.input}
            aria-label="Na šta da te podseti?"
            aria-describedby={`${id}-preview ${id}-error`}
            aria-invalid={error ? true : undefined}
            placeholder="pozovi banku sutra u 9h"
            value={draft.title}
            maxLength={MAX_TITLE}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => {
              setError("");
              setDraft({ ...draft, title: event.target.value });
            }}
          />
          {!reminder && (
            <p id={`${id}-preview`} className={styles.preview}>
              {title ? <strong>{title}</strong> : ""}
            </p>
          )}
        </div>
        {!isOwner && <p className={styles.muted}>Zajednički podsetnik, dodao {reminder.ownerName}.</p>}
        <div className={styles.fields}>
          <div className={styles.chips} role="group" aria-label="Brzi izbor datuma">
            {[["Danas", 0], ["Sutra", 1], ["Za 7 dana", 7]].map(([label, offset]) => {
              const other = addDays(today, Number(offset));
              return (
                <button key={label} type="button" className={styles.chip} aria-pressed={day === other} onClick={() => chooseDay(other)}>
                  {label}
                </button>
              );
            })}
          </div>
          <div className={styles.pickers}>
            <DateField label="Datum" value={day} display={day ? formatDay(day, today) : "Izaberi datum"} onChange={chooseDay} />
            <TimeField label="Vreme" value={time} empty="Izaberi vreme" onChange={chooseTime} />
            {isOwner && (
              <ToggleField
                label="Privatno"
                hint="Privatan podsetnik stiže samo tebi"
                text={draft.isPrivate ? "Stiže samo tebi" : `Stiže i: ${others.join(", ") || "partner, kad dobije nalog"}`}
                isOn={draft.isPrivate}
                onChange={(isPrivate) => setDraft({ ...draft, isPrivate })}
              />
            )}
          </div>
        </div>
        <div>
          <RepeatField value={repeat} firstDay={day ?? today} onChange={(next) => choose({ repeat: next, ...(next && !day && { day: today }) })} />
          {plan && "at" in plan && <p className={styles.preview}>Sledeći put: {formatReminder(plan.at, now)}.</p>}
        </div>
        <div className={styles.field}>
          <label htmlFor={`${id}-note`}>Tekst, ako treba</label>
          <textarea
            id={`${id}-note`}
            className={styles.input}
            rows={2}
            maxLength={MAX_NOTE}
            value={draft.note}
            onChange={(event) => setDraft({ ...draft, note: event.target.value })}
          />
        </div>
        {(!reminder || isDirty) && (
          <div className={styles.saveBar}>
            <p id={`${id}-error`} role="alert" className={styles.error}>
              {error}
            </p>
            <button type="submit" className="button" disabled={pending}>
              {pending ? "Čuvam…" : "Sačuvaj"}
            </button>
          </div>
        )}
        {reminder && !isDirty && error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        {reminder && (reminder.repeat || isOwner) && (
          <div className={styles.buttonRow}>
            {reminder.repeat && (
              <button
                type="button"
                className="button secondary"
                title="Izostavlja samo sledeći put, a posle se nastavlja"
                disabled={pending || isDirty}
                onClick={() => run(() => skipReminder(reminder.id), finish(`Preskočeno: ${formatReminder(reminder.remindAt, now)}`))}
              >
                Preskoči sledeći
              </button>
            )}
            {isOwner && (
              <ConfirmButton
                label="Obriši"
                confirmLabel="Obriši zauvek?"
                hint="Briše zauvek, traži još jedan dodir"
                disabled={pending}
                onConfirm={() => run(() => deleteReminder(reminder.id), finish("Obrisano."))}
              />
            )}
          </div>
        )}
      </form>
    </Sheet>
  );
}
