"use client";

import { ListChecks, Lock, Repeat } from "lucide-react";
import { useState, useTransition } from "react";
import { openRef } from "@/actions/planner";
import { formatShortDay, type Day } from "@/lib/day";
import { dayOf, timeOf } from "@/lib/reminder";
import { describeRule } from "@/lib/repeat";
import { snippet } from "@/lib/search-match";
import type { Item, Reminder } from "@/lib/types";
import { useApp } from "./AppProvider";
import { ItemSheet } from "./ItemSheet";
import { Marked } from "./Marked";
import { ReminderSheet } from "./ReminderSheet";
import reminders from "./reminders.module.css";
import styles from "./ui.module.css";

/** Dodir na podsetnik uz obavezu otvara tu obavezu. `today` je pravi datum, a `words` su reči koje se traže. */
export function ReminderRow({
  reminder,
  today,
  isPast = false,
  showDate = isPast,
  words = [],
}: {
  reminder: Reminder;
  today: Day;
  isPast?: boolean;
  /** Kad red nije pod naslovom svog dana. */
  showDate?: boolean;
  words?: string[];
}) {
  const { user, showToast } = useApp();
  const [isOpening, start] = useTransition();
  const [opened, setOpened] = useState<{ item: Item } | "reminder" | null>(null);
  const { itemId, title, note, repeat, remindAt } = reminder;
  const close = () => setOpened(null);

  const open = () => {
    if (!itemId) return setOpened("reminder");
    start(async () => {
      const result = await openRef("task", itemId).catch(() => ({ error: "Nije otvoreno. Proveri vezu, pa pokušaj ponovo." }));
      if ("error" in result) showToast({ message: result.error });
      else if ("item" in result) setOpened(result);
    });
  };

  const meta = [
    showDate && formatShortDay(dayOf(remindAt), today),
    itemId && "Uz obavezu",
    repeat && describeRule(repeat, today),
    reminder.ownerId !== user.id && `Dodao ${reminder.ownerName}`,
  ].filter(Boolean);

  return (
    <li className={styles.item}>
      <button type="button" className={`${styles.row} ${styles.habitRow}`} title={itemId ? "Otvori obavezu" : "Otvori i izmeni"} aria-haspopup="dialog" aria-busy={isOpening} onClick={open}>
        <span className={isPast ? `${reminders.time} ${reminders.past}` : reminders.time}>{timeOf(remindAt)}</span>
        <span className={`${styles.rowMain} ${styles.rowSplit}`}>
          <span className={styles.rowText}>
            <span className={styles.rowTitle}>
              <Marked text={title} words={words} />
            </span>
            {note && (
              <span className={reminders.note}>
                <Marked text={words.length > 0 ? snippet(note, words) : note} words={words} />
              </span>
            )}
            {meta.length > 0 && <span className={styles.meta}>{meta.join(" · ")}</span>}
          </span>
          <span className={styles.rowIcons}>
            {itemId && <ListChecks size={16} aria-hidden="true" />}
            {(repeat || reminder.seriesId) && <Repeat size={16} role="img" aria-label="Ponavlja se" />}
            {reminder.isPrivate && <Lock size={16} role="img" aria-label="Privatno" />}
          </span>
        </span>
      </button>
      {opened === "reminder" && <ReminderSheet reminder={reminder} onClose={close} />}
      {opened && opened !== "reminder" && <ItemSheet item={opened.item} onClose={close} />}
    </li>
  );
}
