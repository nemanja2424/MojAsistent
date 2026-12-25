"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { createItem } from "@/actions/items";
import { currentDay, formatShortDay, localNow } from "@/lib/day";
import { parseQuickEntry } from "@/lib/quick-entry";
import { MAX_NOTE, MAX_TITLE } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import { ItemFields, normalizeDetails, type ItemDetails } from "./ItemFields";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

export function QuickAdd() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={styles.addButton} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Plus size={28} aria-hidden="true" />
        <span>Dodaj</span>
      </button>
      {open && <QuickAddSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function QuickAddSheet({ onClose }: { onClose: () => void }) {
  const { timezone, dayEndsAt, areas, showToast } = useApp();
  const { pending, run } = useAction();
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState("");
  // Ono što je promenjeno dodirom ima prednost nad onim što piše u polju.
  const [chosen, setChosen] = useState<Partial<ItemDetails>>({});
  const [moment] = useState(() => {
    const now = new Date();
    return { today: currentDay(now, timezone, dayEndsAt), now: localNow(now, timezone) };
  });

  const parsed = parseQuickEntry(text, {
    ...moment,
    dayEndsAt,
    areas,
    // Uklonjen datum znači da ga je unos pogrešno prepoznao, pa te reči ostaju u nazivu.
    dates: chosen.dueDate !== null,
    times: chosen.dueTime !== null,
  });
  const { title, ...parsedDetails } = parsed;
  const details = normalizeDetails<ItemDetails>({ ...parsedDetails, ...chosen });

  const choose = (next: ItemDetails) => {
    const changed = Object.fromEntries(
      Object.entries(next).filter(([key, value]) => value !== details[key as keyof ItemDetails]),
    );
    setChosen({ ...chosen, ...changed });
  };

  const save = () => {
    if (!title) {
      setError(text.trim() ? "Dodaj i šta treba da uradiš." : "Upiši šta treba da uradiš.");
      return;
    }
    setError("");
    run(() => createItem({ ...details, title, note: note ?? "" }), {
      onError: setError,
      onSuccess: () => {
        const when = details.dueDate ? formatShortDay(details.dueDate, moment.today) : "bez datuma";
        showToast({ message: `Dodato: ${title} (${when})` });
        onClose();
      },
    });
  };

  return (
    <Sheet title="Dodaj" isDirty={Boolean(text.trim() || note)} onClose={onClose}>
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
            data-autofocus
            className={styles.input}
            aria-label="Šta treba da uradiš?"
            aria-describedby="quick-preview quick-error"
            aria-invalid={error ? true : undefined}
            placeholder="zubar 14.2. u 15h"
            value={text}
            maxLength={MAX_TITLE}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => {
              setText(event.target.value);
              setError("");
            }}
          />
          <p id="quick-preview" className={styles.preview}>
            {title ? <strong>{title}</strong> : "Možeš i: sutra pozovi Marka, odluka: pravila giveawaya"}
          </p>
        </div>
        <ItemFields value={details} onChange={choose} />
        {note === null ? (
          <button type="button" className={styles.textButton} onClick={() => setNote("")}>
            Dodaj belešku
          </button>
        ) : (
          <textarea
            className={styles.input}
            aria-label="Beleška"
            placeholder="Beleška"
            rows={3}
            maxLength={MAX_NOTE}
            autoFocus
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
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
