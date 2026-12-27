"use client";

import { Plus } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { createItem } from "@/actions/items";
import { createSeries } from "@/actions/series";
import { calendarDate, currentDay, formatShortDay, localNow, logicalDay, startOfWeek, type Day } from "@/lib/day";
import { describeRule, toRule, type RepeatChoice } from "@/lib/repeat";
import type { Item, Suggestion } from "@/lib/types";
import { isDay, MAX_NAME, MAX_TITLE } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import {
  chooseDetails, entryFrom, hasContent, NoteField, readEntry, Suggestions, useEntry, type Moment,
} from "./entry";
import { Segmented } from "./fields";
import { HabitSheet } from "./HabitSheet";
import { ItemFields, type ItemDetails } from "./ItemFields";
import { ReminderSheet } from "./ReminderSheet";
import { RepeatField } from "./RepeatField";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";
import { WeekPlan, type Draft } from "./WeekPlan";

const MODES = [
  { value: "one", label: "Jedna obaveza" },
  { value: "week", label: "Pon–ned" },
] as const;

type Props = {
  openItems: Item[];
  /** Ranije upisano, najčešće prvo. */
  suggestions: Suggestion[];
};

/** Šta dodaje dugme na ovim stranama. Na ostalima dodaje obavezu. */
const ADDS: Record<string, { what: "habit" | "reminder"; label: string }> = {
  "/navike": { what: "habit", label: "Dodaj naviku" },
  "/podsetnici": { what: "reminder", label: "Dodaj podsetnik" },
};

/** Dugme stoji samo tamo gde se planira: Danas, Plan i tekuća nedelja, a na stranama Navike i Podsetnici dodaje baš to. */
function useHasButton(): boolean {
  const { today } = useApp();
  const pathname = usePathname();
  const week = useSearchParams().get("od");
  if (pathname === "/nedelja") return !isDay(week) || startOfWeek(week) >= startOfWeek(today);
  return pathname === "/danas" || pathname === "/plan" || pathname in ADDS;
}

/** Prozor se otvara i sa drugih mesta, npr. iz meseca za izabrani dan ili iz Rajkinog odgovora, pa radi i na stranama bez dugmeta. */
export function QuickAdd(props: Props) {
  const { adding, startAdding, stopAdding, showToast } = useApp();
  /** Nedovršen unos čeka dok se ne sačuva ili ne odbaci. Pamti i dan za koji je započet. */
  const [draft, setDraft] = useState<{ day: Day | null } | null>(null);
  const adds = ADDS[usePathname()];
  const hasButton = useHasButton();
  const isItem = adding?.what === "one" || adding?.what === "week";
  return (
    <>
      {hasButton && (
        <button
          type="button"
          className={styles.addButton}
          title={adds?.label ?? "Dodaj obavezu ili odluku"}
          aria-haspopup="dialog"
          onClick={() => startAdding({ what: adds?.what ?? "one" })}
        >
          <Plus size={28} aria-hidden="true" />
          <span>{adds?.label ?? "Dodaj"}</span>
        </button>
      )}
      {adding?.what === "habit" && <HabitSheet suggestedName={adding.text.slice(0, MAX_NAME)} onClose={stopAdding} />}
      {adding?.what === "reminder" && <ReminderSheet text={adding.text.slice(0, MAX_TITLE)} onClose={stopAdding} />}
      {(draft || isItem) && (
        <QuickAddSheet
          {...props}
          isOpen={isItem}
          day={adding?.day ?? draft?.day ?? undefined}
          isWeek={adding?.what === "week"}
          text={adding?.text.slice(0, MAX_TITLE) ?? ""}
          isWaiting={draft !== null}
          onHide={() => {
            setDraft({ day: adding?.day ?? draft?.day ?? null });
            stopAdding();
            showToast({ message: "Nije sačuvano, ali te upisano čeka kad ponovo otvoriš Dodaj." });
          }}
          onClose={() => {
            setDraft(null);
            stopAdding();
          }}
        />
      )}
    </>
  );
}

type SheetProps = Props & {
  isOpen: boolean;
  day?: Day;
  /** Sa čim se otvara. Važi samo za nov unos. */
  isWeek: boolean;
  text: string;
  /** Unutra je ranije započet unos. */
  isWaiting: boolean;
  /** Zatvoreno sa nečim upisanim. */
  onHide: () => void;
  /** Sačuvano, odbačeno ili prazno. */
  onClose: () => void;
};

function QuickAddSheet({ openItems, suggestions, isOpen, day, isWeek, text, isWaiting, onHide, onClose }: SheetProps) {
  const { timezone, dayEndsAt, areas, newItems, showToast } = useApp();
  const { pending, run } = useAction();
  const [mode, setMode] = useState<(typeof MODES)[number]["value"]>(isWeek ? "week" : "one");
  const [moment] = useState<Moment>(() => {
    const now = new Date();
    return { today: currentDay(now, timezone, dayEndsAt), now: localNow(now, timezone) };
  });

  const one = useEntry(text);
  const [error, setError] = useState("");
  const { title, details, repeat } = readEntry(one.state, { ...moment, dayEndsAt, areas, day, newItems });

  const firstDay = details.dueDate ? logicalDay(details.dueDate, details.dueTime, dayEndsAt) : moment.today;

  const chooseRepeat = (next: RepeatChoice | null) => {
    const { chosen } = one.state;
    const dueDate = details.dueDate ?? calendarDate(moment.today, chosen.dueTime ?? null, dayEndsAt);
    one.setState({ ...one.state, repeat: next, chosen: next ? { ...chosen, dueDate } : chosen });
  };
  const chooseFields = (next: ItemDetails) => {
    const state = chooseDetails(one.state, details, next);
    if (!repeat || next.dueDate === details.dueDate) return one.setState(state);
    // Novi datum određuje i dan ponavljanja, a bez datuma nema ponavljanja.
    one.setState({ ...state, repeat: next.dueDate ? { ...repeat, monthDay: null } : null });
  };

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
    const item = { ...details, title, note: one.state.note ?? "" };
    const rule = repeat && toRule(repeat, firstDay);
    run(() => (rule ? createSeries(item, rule) : createItem(item)), {
      onError: setError,
      onSuccess: () => {
        const when = rule
          ? describeRule(rule, moment.today)
          : details.dueDate ? formatShortDay(details.dueDate, moment.today) : "bez datuma";
        showToast({ message: `Dodato: ${title} (${when})` });
        // Započet plan nedelje se ne gubi kad se sačuva jedna obaveza.
        if (!hasPlan) return onClose();
        one.reset();
        setMode("week");
      },
    });
  };

  return (
    <Sheet title="Dodaj" isOpen={isOpen} isDirty={hasOne || hasPlan} onDiscard={onClose} onClose={hasOne || hasPlan ? onHide : onClose}>
      {isWaiting && text && (
        <p className={styles.muted}>Ovde je tvoj ranije započet unos. Sačuvaj ga ili zatvori na X, pa ponovo dodirni link.</p>
      )}
      <Segmented label="Šta dodaješ" options={[...MODES]} value={mode} onChange={setMode} />

      {/* Oba dela ostaju učitana, pa se prelaskom sa jednog na drugi ništa ne gubi. */}
      <div hidden={mode === "one"}>
        <WeekPlan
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
            placeholder={day ? "zubar u 15h" : "zubar 14.2. u 15h"}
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
            one.setState({ text, note, chosen: { ...chosen, isPrivate: details.isPrivate, ...(details.dueDate && { dueDate: details.dueDate }) } });
            setError("");
          }}
        />
        <ItemFields value={details} onChange={chooseFields} />
        <RepeatField value={repeat} firstDay={firstDay} onChange={chooseRepeat} />
        <NoteField value={one.state.note} onChange={(note) => one.setState({ ...one.state, note })} />
        <div className={styles.saveBar}>
          <p id="quick-error" role="alert" className={styles.error}>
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
