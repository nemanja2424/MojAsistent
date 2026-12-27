"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import type { Day, Time } from "@/lib/day";
import { parseQuickEntry, plainText, type QuickEntryContext } from "@/lib/quick-entry";
import type { RepeatChoice } from "@/lib/repeat";
import type { Suggestion } from "@/lib/types";
import { MAX_NOTE } from "@/lib/validation";
import { normalizeDetails, type ItemDetails } from "./ItemFields";
import styles from "./ui.module.css";

/** Trenutak otvaranja prozora, da se „sutra“ ne promeni dok se kuca. */
export type Moment = { today: Day; now: { date: Day; time: Time } };

/** Tekst i ono što je izabrano dodirom. Izabrano ima prednost nad onim što piše. */
export type EntryState = {
  text: string;
  chosen: Partial<ItemDetails>;
  /** null: polje za belešku nije otvoreno */
  note: string | null;
  /** Bez ovoga ponavljanje prati tekst. */
  repeat?: RepeatChoice | null;
};

export const EMPTY_ENTRY: EntryState = { text: "", chosen: {}, note: null };

export const hasContent = ({ text, note }: EntryState) => Boolean(text.trim() || note?.trim());

export function useEntry(text = "") {
  const [state, setState] = useState<EntryState>({ ...EMPTY_ENTRY, text });
  return { state, setState, reset: () => setState(EMPTY_ENTRY) };
}

export function readEntry(
  { text, chosen, repeat: chosenRepeat }: Pick<EntryState, "text" | "chosen" | "repeat">,
  { newItems, ...context }: Omit<QuickEntryContext, "dates" | "times"> & { newItems: Pick<ItemDetails, "isPrivate" | "areaId"> },
): { title: string; details: ItemDetails; repeat: RepeatChoice | null } {
  const { title, repeat, ...parsed } = parseQuickEntry(text, {
    ...context,
    // Uklonjen datum znači da ga je unos pogrešno prepoznao, pa te reči ostaju u nazivu.
    dates: chosen.dueDate !== null,
    times: chosen.dueTime !== null,
  });
  // Privatnost i oblast su iz podešavanja naloga, dok tekst ili dodir ne kažu drugačije.
  const details = { isPrivate: newItems.isPrivate, reminder: null, ...parsed, areaId: parsed.areaId ?? newItems.areaId, ...chosen };
  return { title, details: normalizeDetails<ItemDetails>(details), repeat: chosenRepeat !== undefined ? chosenRepeat : repeat };
}

/** Pamti samo polja koja su zaista promenjena; ostala i dalje prate tekst. */
export function chooseDetails(state: EntryState, current: ItemDetails, next: ItemDetails): EntryState {
  const changed = Object.fromEntries(
    Object.entries(next).filter(([key, value]) => value !== current[key as keyof ItemDetails]),
  );
  return { ...state, chosen: { ...state.chosen, ...changed } };
}

/** Upis postojeće stavke nazad u polja. Prazna polja i dalje mogu da se popune iz teksta. */
export function entryFrom({ title, kind, areaId, dueTime, endTime, isPrivate }: Suggestion, note: string | null): EntryState {
  return {
    text: title,
    note,
    chosen: { kind, isPrivate, ...(areaId && { areaId }), ...(dueTime && { dueTime }), ...(endTime && { endTime }) },
  };
}

export function NoteField({ value, onChange }: { value: string | null; onChange: (value: string) => void }) {
  if (value === null) {
    return (
      <button type="button" className={styles.textButton} onClick={() => onChange("")}>
        Dodaj belešku
      </button>
    );
  }
  return (
    <textarea
      className={styles.input}
      aria-label="Beleška"
      placeholder="Beleška"
      rows={3}
      maxLength={MAX_NOTE}
      // Tastatura se otvara samo za novu belešku, a ne kad se postojeća učita za izmenu.
      autoFocus={value === ""}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

const VISIBLE = 6;

/** Ranije upisane obaveze, najčešće prve. Dok se kuca, ostaju samo one koje odgovaraju. */
export function Suggestions({
  items,
  text,
  hint,
  onPick,
}: {
  items: Suggestion[];
  text: string;
  hint: string;
  onPick: (item: Suggestion) => void;
}) {
  const typed = plainText(text.trim());
  const matching = items
    .filter(({ title }) => plainText(title).includes(typed) && plainText(title) !== typed)
    .slice(0, VISIBLE);
  if (matching.length === 0) return null;
  return (
    <div className={styles.chips} role="group" aria-label="Ranije upisano">
      {matching.map((item) => (
        <button key={item.title} type="button" className={styles.chip} title={hint} onClick={() => onPick(item)}>
          <Plus size={16} aria-hidden="true" />
          <span className={styles.chipText}>{item.title}</span>
          {item.dueTime && <small>{item.dueTime}</small>}
        </button>
      ))}
    </div>
  );
}
