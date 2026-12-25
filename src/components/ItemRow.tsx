"use client";

import { Check, Lock, Repeat, StickyNote } from "lucide-react";
import { useOptimistic, useState } from "react";
import { moveItem, setItemStatus } from "@/actions/items";
import { addDays, calendarDate, formatDay, formatShortDay } from "@/lib/day";
import type { Item } from "@/lib/types";
import { useAction, useApp } from "./AppProvider";
import { useBulk } from "./Bulk";
import { ItemSheet } from "./ItemSheet";
import styles from "./ui.module.css";

export function ItemRow({
  item,
  showDate = false,
  showKind = false,
  isPast = false,
  moreCount,
  isSelectable = false,
}: {
  item: Item;
  showDate?: boolean;
  showKind?: boolean;
  /** Nudi Danas, Sutra, Drugi datum i Odustajem. */
  isPast?: boolean;
  /** Koliko još termina iste stalne obaveze ima u ovoj grupi. */
  moreCount?: number;
  /** Može da se izabere za grupne akcije. */
  isSelectable?: boolean;
}) {
  const { today, dayEndsAt, user, showToast } = useApp();
  const { pending, run } = useAction();
  const bulk = useBulk();
  const isSelecting = isSelectable && Boolean(bulk?.isActive);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useOptimistic(item.status);
  const isDone = status === "done";
  const { id, title } = item;

  const changeStatus = (next: Item["status"], message: string) =>
    run(() => setItemStatus(id, next), {
      optimistic: () => setStatus(next),
      onSuccess: () => showToast({ message, undo: () => setItemStatus(id, item.status) }),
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
    showKind && item.kind === "decision" && "Odluka",
    status === "dropped" && "Odustao",
    status !== "open" && item.closedById && item.closedById !== user.id && `Zatvorio ${item.closedByName}`,
    showDate && item.dueDate && formatShortDay(item.dueDate, today),
    item.dueTime && `${item.dueTime}${item.endTime ? `–${item.endTime}` : ""}${isAfterMidnight && !showDate ? " posle ponoći" : ""}`,
    moreCount && (isSelecting ? "samo ovaj termin" : `još ${moreCount} ${moreCount % 10 === 1 && moreCount % 100 !== 11 ? "termin" : "termina"}`),
    item.areaName,
    item.ownerId !== user.id && `Dodao ${item.ownerName}`,
  ].filter(Boolean);

  const content = (
    <>
      <span className={status === "open" ? styles.rowTitle : `${styles.rowTitle} ${styles.closed}`}>{title}</span>
      {(meta.length > 0 || item.note || item.isPrivate || item.series) && (
        <span className={styles.meta}>
          {meta.join(" · ")}
          {item.series && <Repeat size={14} role="img" aria-label="Ponavlja se" />}
          {item.isPrivate && <Lock size={14} role="img" aria-label="Privatno" />}
          {item.note && <StickyNote size={14} role="img" aria-label="Ima belešku" />}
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
          <span className={styles.rowMain}>{content}</span>
        </button>
      </li>
    );
  }

  return (
    <li className={styles.item}>
      <div className={styles.row}>
        <button
          type="button"
          role="checkbox"
          aria-checked={isDone}
          aria-label={title}
          className={styles.check}
          title={isDone ? "Vrati u nezavršene" : "Označi kao završeno"}
          disabled={pending}
          onClick={() => (isDone ? changeStatus("open", `Vraćeno: ${title}`) : changeStatus("done", `Završeno: ${title}`))}
        >
          <span>{isDone && <Check size={18} strokeWidth={3} aria-hidden="true" />}</span>
        </button>
        <button type="button" className={styles.rowMain} title="Otvori i izmeni" aria-haspopup="dialog" onClick={() => setEditing(true)}>
          {content}
        </button>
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
            Drugi datum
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
      {editing && <ItemSheet item={item} onClose={() => setEditing(false)} />}
    </li>
  );
}
