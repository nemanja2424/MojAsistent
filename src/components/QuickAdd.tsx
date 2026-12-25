"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { createItem } from "@/actions/items";
import { currentDay, formatShortDay, localNow } from "@/lib/day";
import type { Item, Suggestion } from "@/lib/types";
import { MAX_TITLE } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import {
  chooseDetails, entryFrom, hasContent, NoteField, readEntry, Suggestions, useEntry, type Moment,
} from "./entry";
import { Segmented } from "./fields";
import { ItemFields } from "./ItemFields";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";
import { WeekPlan, type Draft } from "./WeekPlan";

const MODES = [
  { value: "one", label: "Jedna obaveza" },
  { value: "seven", label: "7 dana" },
  { value: "week", label: "Pon–ned" },
] as const;

type Props = {
  openItems: Item[];
  /** Ranije upisano, najčešće prvo. */
  suggestions: Suggestion[];
};

export function QuickAdd(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={styles.addButton}
        title="Dodaj obavezu ili odluku"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Plus size={28} aria-hidden="true" />
        <span>Dodaj</span>
      </button>
      {open && <QuickAddSheet {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function QuickAddSheet({ openItems, suggestions, onClose }: Props & { onClose: () => void }) {
  const { timezone, dayEndsAt, areas, showToast } = useApp();
  const { pending, run } = useAction();
  const [mode, setMode] = useState<(typeof MODES)[number]["value"]>("one");
  const [moment] = useState<Moment>(() => {
    const now = new Date();
    return { today: currentDay(now, timezone, dayEndsAt), now: localNow(now, timezone) };
  });

  const one = useEntry();
  const [error, setError] = useState("");
  const { title, details } = readEntry(one.state, { ...moment, dayEndsAt, areas });

  const plan = useEntry();
  const [drafts, setDrafts] = useState<Draft[]>([]);

  const hasOne = hasContent(one.state);
  const hasPlan = drafts.length > 0 || hasContent(plan.state);

  const save = () => {
    if (!title) {
      setError(one.state.text.trim() ? "Dodaj i šta treba da uradiš." : "Upiši šta treba da uradiš.");
      return;
    }
    setError("");
    run(() => createItem({ ...details, title, note: one.state.note ?? "" }), {
      onError: setError,
      onSuccess: () => {
        const when = details.dueDate ? formatShortDay(details.dueDate, moment.today) : "bez datuma";
        showToast({ message: `Dodato: ${title} (${when})` });
        // Započet plan nedelje se ne gubi kad se sačuva jedna obaveza.
        if (!hasPlan) return onClose();
        one.reset();
        setMode("week");
      },
    });
  };

  return (
    <Sheet title="Dodaj" isDirty={hasOne || hasPlan} onClose={onClose}>
      <Segmented label="Šta dodaješ" options={[...MODES]} value={mode} onChange={setMode} />

      {/* Oba dela ostaju učitana, pa se prelaskom sa jednog na drugi ništa ne gubi. */}
      <div hidden={mode === "one"}>
        <WeekPlan
          mode={mode === "week" ? "week" : "seven"}
          moment={moment}
          drafts={drafts}
          setDrafts={setDrafts}
          entry={plan.state}
          setEntry={plan.setState}
          openItems={openItems}
          suggestions={suggestions}
          onSaved={() => {
            if (!hasOne) return onClose();
            setDrafts([]);
            setMode("one");
          }}
        />
      </div>

      <form
        hidden={mode !== "one"}
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save();
        }}
      >
        <div>
          <input
            data-autofocus
            className={styles.input}
            aria-label="Šta treba da uradiš?"
            aria-describedby="quick-preview quick-error"
            aria-invalid={error ? true : undefined}
            placeholder="zubar 14.2. u 15h"
            value={one.state.text}
            maxLength={MAX_TITLE}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => {
              one.setState({ ...one.state, text: event.target.value });
              setError("");
            }}
          />
          <p id="quick-preview" className={styles.preview}>
            {title ? <strong>{title}</strong> : ""}
          </p>
        </div>
        <Suggestions
          items={suggestions}
          text={one.state.text}
          hint="Upiši ovo u polje"
          onPick={(item) => {
            const { text, chosen, note } = entryFrom(item, one.state.note);
            // Već izabran datum ostaje.
            one.setState({ text, note, chosen: { ...chosen, ...(details.dueDate && { dueDate: details.dueDate }) } });
            setError("");
          }}
        />
        <ItemFields value={details} onChange={(next) => one.setState(chooseDetails(one.state, details, next))} />
        <NoteField value={one.state.note} onChange={(note) => one.setState({ ...one.state, note })} />
        <p id="quick-error" role="alert" className={styles.error}>
          {error}
        </p>
        <button type="submit" className="button" disabled={pending}>
          {pending ? "Čuvam…" : "Sačuvaj"}
        </button>
      </form>
    </Sheet>
  );
}
