"use client";

import { Bell, Check, Lock, Repeat, StickyNote } from "lucide-react";
import { useOptimistic, useState } from "react";
import { moveItem, setItemDoneOn, setItemStatus } from "@/actions/items";
import { addDays, calendarDate, formatDay, formatShortDay, type Day } from "@/lib/day";
import { itemTarget } from "@/lib/speech";
import { hasWords, snippet } from "@/lib/search-match";
import type { Item } from "@/lib/types";
import { useAction, useApp } from "./AppProvider";
import { useBulk } from "./Bulk";
import { ItemSheet } from "./ItemSheet";
import { KindIcon } from "./KindIcon";
import { Marked } from "./Marked";
import search from "./search.module.css";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

export function ItemRow({
  item,
  showDate = false,
  isPast = false,
  moreCount,
  isSelectable = false,
  doneOn,
  words = [],
}: {
  item: Item;
  showDate?: boolean;
  /** Nudi Danas, Sutra, Drugi datum i Odustajem. */
  isPast?: boolean;
  /** Koliko još termina iste stalne obaveze ima u ovoj grupi. */
  moreCount?: number;
  /** Može da se izabere za grupne akcije. */
  isSelectable?: boolean;
  /** Raniji dan za koji se upisuje da je završeno. Bez ovoga je to sada. */
  doneOn?: Day;
  /** Reči iz pretrage: ističu se, a ako su u belešci, vidi se i taj njen deo. */
  words?: string[];
}) {
  const { today, dayEndsAt, user, showToast } = useApp();
  const { pending, run } = useAction();
  const bulk = useBulk();
  const isSelecting = isSelectable && Boolean(bulk?.isActive);
  const [editing, setEditing] = useState(false);
  const [readingNote, setReadingNote] = useState(false);
  const [status, setStatus] = useOptimistic(item.status);
  const isDone = status === "done";
  const { id, title } = item;

  const save = (next: Item["status"]) =>
    next === "done" && doneOn ? setItemDoneOn(id, doneOn) : setItemStatus(id, next);
  const changeStatus = (next: Item["status"], message: string) =>
    run(() => save(next), {
      optimistic: () => setStatus(next),
      onSuccess: () => showToast({ message, undo: () => save(item.status) }),
    });

  const moveTo = (offset: number) => {
    const day = addDays(today, offset);
    const previous = item.dueDate;
    run(() => moveItem(id, calendarDate(day, item.dueTime, dayEndsAt)), {
      onSuccess: () =>
        showToast({
          message: `${title}: ${formatDay(day, today)}`,
          undo: previous ? () => moveItem(id, previous) : undefined,
        }),
    });
  };

  const isAfterMidnight = item.dueTime !== null && item.dueTime < dayEndsAt;
  const meta = [
    status === "dropped" && "Odustao",
    status !== "open" && item.closedById && item.closedById !== user.id && `Zatvorio ${item.closedByName}`,
    showDate && item.dueDate && formatShortDay(item.dueDate, today),
    item.dueTime && `${item.dueTime}${item.endTime ? `–${item.endTime}` : ""}${isAfterMidnight && !showDate ? " posle ponoći" : ""}`,
    moreCount && `još ${moreCount} ${moreCount % 10 === 1 && moreCount % 100 !== 11 ? "termin" : "termina"}`,
    item.areaName,
    item.ownerId !== user.id && `Dodao ${item.ownerName}`,
  ].filter(Boolean);

  const hasReminder = item.remindAt !== null && status === "open";
  const content = (
    <>
      <span className={styles.rowText}>
        <span className={status === "open" ? styles.rowTitle : `${styles.rowTitle} ${styles.closed}`}>
          <Marked text={title} words={words} />
        </span>
        {words.some((word) => !hasWords(title, [word]) && hasWords(item.note, [word])) && (
          <span className={search.excerpt}>
            <Marked text={snippet(item.note, words)} words={words} />
          </span>
        )}
        <span className={styles.meta}>
          <KindIcon kind={item.kind} />
          {/* Prelama se samo između podataka, a ne usred naziva oblasti. */}
          {meta.map((text, index) => (
            <span key={index}>{index < meta.length - 1 ? `${text} ·` : text}</span>
          ))}
        </span>
      </span>
      {(item.isPrivate || item.series || hasReminder || (isSelecting && item.note)) && (
        <span className={styles.rowIcons}>
          {hasReminder && <Bell size={16} role="img" aria-label="Ima podsetnik" />}
          {item.series && <Repeat size={16} role="img" aria-label="Ponavlja se" />}
          {item.isPrivate && <Lock size={16} role="img" aria-label="Privatno" />}
          {isSelecting && item.note && <StickyNote size={16} role="img" aria-label="Ima belešku" />}
        </span>
      )}
    </>
  );

  if (bulk && isSelecting) {
    const isSelected = bulk.isSelected(id);
    return (
      <li className={styles.item}>
        <button
          type="button"
          role="checkbox"
          aria-checked={isSelected}
          className={`${styles.row} ${styles.habitRow} ${styles.selectRow}`}
          onClick={() => bulk.toggle(id)}
        >
          <span className={styles.check} aria-hidden="true">
            <span>{isSelected && <Check size={18} strokeWidth={3} />}</span>
          </span>
          <span className={`${styles.rowMain} ${styles.rowSplit}`}>{content}</span>
        </button>
      </li>
    );
  }

  return (
    <li id={itemTarget(id)} className={styles.item}>
      <div className={styles.row}>
        <button
          type="button"
          role="checkbox"
          aria-checked={isDone}
          aria-label={title}
          className={styles.check}
          title={isDone ? "Vrati u nezavršene" : "Označi kao završeno"}
          disabled={pending}
          onClick={() => (isDone ? changeStatus("open", `Vraćeno: ${title}`) : changeStatus("done", `Završeno${doneOn ? ` za ${formatShortDay(doneOn, today)}` : ""}: ${title}`))}
        >
          <span>{isDone && <Check size={18} strokeWidth={3} aria-hidden="true" />}</span>
        </button>
        <button
          type="button"
          className={`${styles.rowMain} ${styles.rowSplit}`}
          title="Otvori i izmeni"
          aria-haspopup="dialog"
          onClick={() => setEditing(true)}
        >
          {content}
        </button>
        {item.note && (
          <button
            type="button"
            className={styles.noteButton}
            aria-label={`Beleška: ${title}`}
            title="Otvori belešku"
            aria-haspopup="dialog"
            onClick={() => setReadingNote(true)}
          >
            <StickyNote size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      {isPast && (
        <div className={styles.pastActions}>
          <button type="button" className={styles.chip} title="Prebaci na danas" disabled={pending} onClick={() => moveTo(0)}>
            Danas
          </button>
          <button type="button" className={styles.chip} title="Prebaci na sutra" disabled={pending} onClick={() => moveTo(1)}>
            Sutra
          </button>
          <button type="button" className={styles.chip} title="Otvori i izaberi datum" disabled={pending} onClick={() => setEditing(true)}>
            Datum
          </button>
          <button
            type="button"
            className={styles.chip}
            title="Sklanja iz plana, a ostaje među zatvorenima"
            disabled={pending}
            onClick={() => changeStatus("dropped", `Odustao: ${title}`)}
          >
            Odustajem
          </button>
        </div>
      )}
      {readingNote && (
        <Sheet title={title} isDirty={false} onClose={() => setReadingNote(false)}>
          <p className={styles.noteText}>{item.note}</p>
        </Sheet>
      )}
      {editing && <ItemSheet item={item} onClose={() => setEditing(false)} />}
    </li>
  );
}
