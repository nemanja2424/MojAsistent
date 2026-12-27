"use client";

import { Bell, ChevronLeft, ChevronRight, StickyNote, X } from "lucide-react";
import { useState } from "react";
import { createItems } from "@/actions/items";
import { addDays, addMonths, calendarDate, formatDay, formatMonth, formatShortDay, formatWeek, startOfWeek, timeOrder, weekday, type Day } from "@/lib/day";
import { itemDay } from "@/lib/plan";
import { resolveReminder } from "@/lib/reminder";
import type { Item, ItemInput, Suggestion } from "@/lib/types";
import { MAX_TITLE } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import {
  chooseDetails, EMPTY_ENTRY, entryFrom, hasContent, NoteField, readEntry, Suggestions, type EntryState, type Moment,
} from "./entry";
import { ItemFields } from "./ItemFields";
import styles from "./ui.module.css";

/** Obaveza koja je dodata u plan, ali još nije sačuvana. Za svaki dan se čuva posebna stavka. */
export type Draft = Suggestion & Pick<ItemInput, "reminder"> & { key: number; days: Day[]; note: string };

type Repeat = "monthly" | "custom";

const SHORT_DAYS = ["Pon", "Uto", "Sre", "Čet", "Pet", "Sub", "Ned"];

const EVERY_DAY = [
  "Svakog ponedeljka", "Svakog utorka", "Svake srede", "Svakog četvrtka", "Svakog petka", "Svake subote", "Svake nedelje",
];

/** Isti dan u nedelji, od `day` pa narednih mesec dana. */
function monthlyDays(day: Day): Day[] {
  const last = addMonths(day, 1);
  return Array.from({ length: 5 }, (_, index) => addDays(day, index * 7)).filter((other) => other <= last);
}

const countItems = (count: number) => {
  const last = count % 10;
  const isTeen = count % 100 > 10 && count % 100 < 15;
  if (last === 1 && !isTeen) return `${count} stavku`;
  return last >= 2 && last <= 4 && !isTeen ? `${count} stavke` : `${count} stavki`;
};

export function WeekPlan({
  moment,
  drafts,
  setDrafts,
  entry,
  setEntry,
  openItems,
  suggestions,
  onSaved,
}: {
  moment: Moment;
  drafts: Draft[];
  setDrafts: (drafts: Draft[]) => void;
  entry: EntryState;
  setEntry: (entry: EntryState) => void;
  openItems: Item[];
  suggestions: Suggestion[];
  onSaved: () => void;
}) {
  const { dayEndsAt, areas, newItems, showToast } = useApp();
  const { pending, run } = useAction();
  const { today } = moment;
  const thisWeek = startOfWeek(today);
  // Ponedeljkom se nudi tekuća nedelja, a ostalim danima sledeća.
  const [monday, setMonday] = useState(() => (weekday(today) === 1 ? thisWeek : addDays(thisWeek, 7)));
  const [picked, setPicked] = useState(today);
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  /** Datumi izabrani u kalendaru; važe samo dok je gore izabran dan `base`. */
  const [choice, setChoice] = useState<{ base: Day; days: Day[] } | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState("");

  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const day = days.includes(picked) ? picked : days.find((other) => other >= today)!;
  const targets = choice?.base === day ? choice.days : repeat === "monthly" ? monthlyDays(day) : [day];

  const changeDay = (next: Day) => {
    // Kod prilagođenih dana novi dan zamenjuje prethodni, a ostali datumi ostaju.
    setChoice(
      repeat === "custom"
        ? { base: next, days: [...new Set([...targets.filter((other) => other !== day), next])].sort() }
        : null,
    );
    setPicked(next);
  };
  const changeWeek = (offset: number) => {
    const next = addDays(day, offset);
    setMonday(addDays(monday, offset));
    changeDay(next < today ? today : next);
  };
  const toggleRepeat = (next: Repeat) => {
    setRepeat(repeat === next ? null : next);
    setChoice(null);
  };

  const { title, details } = readEntry(entry, { ...moment, dayEndsAt, areas, day, newItems });
  const areaName = (id: string | null) => areas.find((area) => area.id === id)?.name;

  /** Podsetnik je na dan obaveze, a bira se samo vreme. */
  const isMissingTime = details.reminder !== null && !resolveReminder(details.reminder, details).time;

  const append = (list: Draft[], item: Suggestion & Partial<Pick<ItemInput, "reminder">>): Draft[] => [
    ...list,
    { reminder: null, ...item, note: entry.note?.trim() ?? "", days: targets, key: Math.max(0, ...list.map((draft) => draft.key)) + 1 },
  ];
  /** Plan zajedno sa onim što je upisano u polje, a još nije dodato. */
  const complete = title
    ? append(
        drafts.filter((draft) => draft.key !== editing),
        { title, kind: details.kind, areaId: details.areaId, dueTime: details.dueTime,
          endTime: details.endTime, isPrivate: details.isPrivate, reminder: details.reminder },
      )
    : drafts;

  const clearEntry = () => {
    setEntry(EMPTY_ENTRY);
    setRepeat(null);
    setChoice(null);
    setEditing(null);
    setError("");
  };
  const total = complete.reduce((sum, draft) => sum + draft.days.length, 0);
  const isMissingTitle = !title && hasContent(entry);

  const edit = (draft: Draft) => {
    const [firstDay] = draft.days;
    setMonday(startOfWeek(firstDay));
    setPicked(firstDay);
    setChoice({ base: firstDay, days: draft.days });
    setRepeat(draft.days.length > 1 ? "custom" : null);
    const saved = entryFrom(draft, draft.note || null);
    // I kad je oblast uklonjena, da se ne vrati ona iz podešavanja.
    setEntry({ ...saved, chosen: { ...saved.chosen, areaId: draft.areaId, reminder: draft.reminder } });
    setEditing(draft.key);
    setError("");
  };

  const add = () => {
    if (!title) return setError(isMissingTitle ? "Dodaj i šta treba da uradiš." : "Upiši šta treba da uradiš.");
    if (isMissingTime) return setError("Izaberi u koliko sati da te podseti, ili isključi podsetnik.");
    setDrafts(complete);
    clearEntry();
  };

  const save = () => {
    if (isMissingTitle) return setError("Dodaj i šta treba da uradiš.");
    if (title && isMissingTime) return setError("Izaberi u koliko sati da te podseti, ili isključi podsetnik.");
    if (complete.length === 0) return setError("Dodaj bar jednu obavezu.");
    setError("");
    const items = complete.flatMap(({ days: onDays, kind, title, note, areaId, dueTime, endTime, isPrivate, reminder }) =>
      onDays.map((other) => ({
        kind, title, note, areaId, dueDate: calendarDate(other, dueTime, dayEndsAt), dueTime, endTime,
        isPrivate, reminder,
      })),
    );
    run(() => createItems(items), {
      onError: setError,
      onSuccess: () => {
        showToast({ message: `Dodato u plan: ${countItems(items.length)}` });
        clearEntry();
        onSaved();
      },
    });
  };

  const byTime = <T extends { dueTime: string | null }>(list: T[]) =>
    list.toSorted((a, b) => {
      const [first, second] = [timeOrder(a.dueTime, dayEndsAt), timeOrder(b.dueTime, dayEndsAt)];
      return first === second ? 0 : first - second;
    });
  const savedOn = (other: Day) => openItems.filter((item) => itemDay(item, dayEndsAt) === other);
  const draftsOn = (other: Day) => drafts.filter((draft) => draft.days.includes(other));
  const describe = (item: Suggestion) =>
    [
      item.kind === "decision" ? "Odluka" : "Zadatak",
      item.dueTime && `${item.dueTime}${item.endTime ? `–${item.endTime}` : ""}`,
      areaName(item.areaId),
      item.isPrivate && "Privatno",
    ]
      .filter(Boolean)
      .join(" · ");
  const saved = byTime(savedOn(day));

  // Kalendar pokriva mesec dana od izabranog dana, i sve što je već izabrano.
  const monthEnd = addMonths(day, 1);
  const calendarStart = startOfWeek(targets[0] < day ? targets[0] : day);
  const lastDay = targets[targets.length - 1] > monthEnd ? targets[targets.length - 1] : monthEnd;
  const calendar: Day[] = [];
  for (let other = calendarStart; other <= addDays(startOfWeek(lastDay), 6); other = addDays(other, 1)) {
    calendar.push(other);
  }

  return (
    <div className={styles.form}>
      <div className={styles.weekNav}>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Prethodna nedelja"
          title="Prethodna nedelja"
          disabled={monday <= thisWeek}
          onClick={() => changeWeek(-7)}
        >
          <ChevronLeft size={24} aria-hidden="true" />
        </button>
        <span aria-live="polite">
          {formatWeek(monday, today)}
        </span>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Sledeća nedelja"
          title="Sledeća nedelja"
          onClick={() => changeWeek(7)}
        >
          <ChevronRight size={24} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.dayStrip} role="group" aria-label="Izaberi dan">
        {days.map((other) => {
          const count = savedOn(other).length + draftsOn(other).length;
          return (
            <button
              key={other}
              type="button"
              aria-pressed={other === day}
              aria-label={`${formatDay(other, today)}, u planu: ${count}`}
              title={formatDay(other, today)}
              disabled={other < today}
              onClick={() => changeDay(other)}
            >
              <span>{SHORT_DAYS[weekday(other) - 1]}</span>
              <strong>{Number(other.slice(8))}</strong>
              <small>{count > 0 ? count : ""}</small>
            </button>
          );
        })}
      </div>

      <form
        className={styles.composer}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) add();
        }}
      >
        <h3>
          {formatDay(day, today)}
          {day === today && " (danas)"}
        </h3>
        <input
          className={styles.input}
          aria-label={`Šta treba da uradiš: ${formatDay(day, today)}`}
          aria-describedby="plan-error"
          aria-invalid={error ? true : undefined}
          placeholder="trening u 18h"
          value={entry.text}
          maxLength={MAX_TITLE}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(event) => {
            setError("");
            setEntry({ ...entry, text: event.target.value });
          }}
        />
        {editing === null && (
          <Suggestions
            items={suggestions}
            text={entry.text}
            hint={targets.length > 1 ? "Dodaj za izabrane datume" : "Dodaj u izabrani dan"}
            onPick={(item) => {
              setDrafts(append(drafts, { ...item, isPrivate: details.isPrivate }));
              clearEntry();
            }}
          />
        )}
        <ItemFields value={details} onChange={(next) => setEntry(chooseDetails(entry, details, next))} withDate={false} />
        <div className={styles.repeatButtons} role="group" aria-label="Više datuma">
          <button
            type="button"
            className={styles.chip}
            title="Isti dan u nedelji, narednih mesec dana"
            aria-pressed={repeat === "monthly"}
            onClick={() => toggleRepeat("monthly")}
          >
            Mesečna obaveza
          </button>
          <button
            type="button"
            className={styles.chip}
            title="Sam biraš datume u narednih mesec dana"
            aria-pressed={repeat === "custom"}
            onClick={() => toggleRepeat("custom")}
          >
            Prilagođeni dani
          </button>
        </div>
        {repeat && (
          <div className={styles.field}>
            <p id="calendar-hint" className={styles.muted}>
              {repeat === "monthly"
                ? `${EVERY_DAY[weekday(day) - 1]} do ${formatShortDay(monthEnd, today)}. Dodirom izbaci ili dodaj datum.`
                : "Dodirni sve datume koji ti trebaju."}
            </p>
            <div className={styles.calendar} role="group" aria-labelledby="calendar-hint">
              {SHORT_DAYS.map((name) => (
                <span key={name} aria-hidden="true">
                  {name}
                </span>
              ))}
              {calendar.map((other, index) => {
                const isOn = targets.includes(other);
                const showMonth = index === 0 || other.endsWith("-01");
                return (
                  <button
                    key={other}
                    type="button"
                    aria-pressed={isOn}
                    aria-label={formatDay(other, today)}
                    title={formatDay(other, today)}
                    // Bar jedan datum mora da ostane.
                    disabled={other < today || (!isOn && other > lastDay) || (isOn && targets.length === 1)}
                    onClick={() =>
                      setChoice({
                        base: day,
                        days: isOn ? targets.filter((one) => one !== other) : [...targets, other].sort(),
                      })
                    }
                  >
                    {Number(other.slice(8))}
                    {showMonth && <small>{formatMonth(other, today).slice(0, 3).toLowerCase()}</small>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <NoteField value={entry.note} onChange={(note) => setEntry({ ...entry, note })} />
        <p id="plan-error" role="alert" className={styles.error}>
          {error}
        </p>
        <div className={styles.buttonRow}>
          <button type="submit" className="button secondary" disabled={pending || !hasContent(entry)}>
            {editing !== null
              ? "Potvrdi izmenu"
              : targets.length > 1
                ? `Dodaj za izabrane datume (${targets.length})`
                : `Dodaj za ${formatShortDay(targets[0], today)}`}
          </button>
          {editing !== null && (
            <button type="button" className="button secondary" onClick={clearEntry}>
              Otkaži izmenu
            </button>
          )}
        </div>
      </form>

      {drafts.length > 0 && (
        <section aria-labelledby="drafts-title">
          <h3 id="drafts-title" className={styles.listTitle}>
            Dodato, još nije sačuvano
          </h3>
          <ul className={styles.list}>
            {drafts.map((draft) => (
              <li key={draft.key} className={styles.item}>
                <div className={styles.draft} data-editing={draft.key === editing || undefined}>
                  <button type="button" className={styles.rowMain} title="Izmeni pre čuvanja" onClick={() => edit(draft)}>
                    <span className={styles.rowTitle}>{draft.title}</span>
                    <span className={styles.meta}>
                      {describe(draft)}
                      {draft.reminder && <Bell size={14} role="img" aria-label="Ima podsetnik" />}
                      {draft.note && <StickyNote size={14} role="img" aria-label="Ima belešku" />}
                    </span>
                    <span className={styles.meta}>
                      {draft.days.map((other) => formatShortDay(other, today)).join(" · ")}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={`Ukloni: ${draft.title}`}
                    title={draft.days.length > 1 ? "Ukloni za sve datume" : "Ukloni iz ovog plana"}
                    onClick={() => {
                      setDrafts(drafts.filter((other) => other.key !== draft.key));
                      if (draft.key === editing) clearEntry();
                    }}
                  >
                    <X size={20} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {saved.length > 0 && (
        <section aria-labelledby="saved-title">
          <h3 id="saved-title" className={styles.listTitle}>
            Već u planu: {formatShortDay(day, today)}
          </h3>
          <ul className={styles.list}>
            {saved.map((item) => (
              <li key={item.id} className={styles.item}>
                <div className={styles.draft}>
                  <div className={`${styles.rowMain} ${styles.savedItem}`}>
                    <span className={styles.rowTitle}>{item.title}</span>
                    <span className={styles.meta}>{describe(item)}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={styles.saveBar}>
        <button type="button" className="button" disabled={pending || complete.length === 0} onClick={save}>
          {pending ? "Čuvam…" : complete.length > 0 ? `Sačuvaj ${countItems(total)}` : "Sačuvaj"}
        </button>
      </div>
    </div>
  );
}
