"use client";

import { useId, useState } from "react";
import { repeatItem, stopSeries, updateFollowing } from "@/actions/series";
import { addDays, calendarDate, formatDay, logicalDay } from "@/lib/day";
import { toReminder } from "@/lib/reminder";
import { describeRule, firstOccurrence, toRule, type RepeatChoice } from "@/lib/repeat";
import { deleteItem, setItemStatus, updateItem } from "@/actions/items";
import type { Item, ItemInput } from "@/lib/types";
import { MAX_NOTE, MAX_TITLE } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";
import { ItemFields } from "./ItemFields";
import { RepeatField } from "./RepeatField";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

export function ItemSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const { today, dayEndsAt, user, showToast } = useApp();
  const isOwner = item.ownerId === user.id;
  const { pending, run } = useAction();
  const id = useId();
  const [original] = useState<ItemInput>({
    kind: item.kind,
    title: item.title,
    note: item.note,
    areaId: item.areaId,
    dueDate: item.dueDate,
    dueTime: item.dueTime,
    endTime: item.endTime,
    isPrivate: item.isPrivate,
    reminder: toReminder(item.remindAt, item),
  });
  const [draft, setDraft] = useState(original);
  const [repeat, setRepeat] = useState<RepeatChoice | null>(null);
  const [error, setError] = useState("");
  const isDirty = repeat !== null || JSON.stringify(draft) !== JSON.stringify(original);

  const setStatus = (status: Item["status"], message: string) =>
    run(() => setItemStatus(item.id, status), {
      onError: setError,
      onSuccess: () => {
        showToast({ message, undo: () => setItemStatus(item.id, item.status) });
        onClose();
      },
    });

  const { series, occurrenceDate } = item;
  const firstDay = draft.dueDate ? logicalDay(draft.dueDate, draft.dueTime, dayEndsAt) : today;
  const rule = repeat && toRule(repeat, firstDay);
  const nextDay = rule && firstOccurrence(rule, firstDay < today ? today : addDays(firstDay, 1));
  const chooseRepeat = (next: RepeatChoice | null) => {
    setRepeat(next);
    if (next && !draft.dueDate) setDraft({ ...draft, dueDate: calendarDate(today, draft.dueTime, dayEndsAt) });
  };

  const saveFollowing = () => {
    setError("");
    run(() => updateFollowing(item.id, draft), {
      onError: setError,
      onSuccess: () => {
        showToast({ message: "Sačuvano za ovaj i naredne termine." });
        onClose();
      },
    });
  };

  return (
    <Sheet title={item.kind === "decision" ? "Odluka" : "Zadatak"} isDirty={isDirty} onClose={onClose}>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          setError("");
          run(() => (rule ? repeatItem(item.id, draft, rule) : updateItem(item.id, draft)), {
            onError: setError,
            onSuccess: () => {
              showToast({ message: rule ? `Ponavlja se: ${draft.title.trim()} (${describeRule(rule, today)})` : "Sačuvano." });
              onClose();
            },
          });
        }}
      >
        <div className={styles.field}>
          <label htmlFor={`${id}-title`}>Naziv</label>
          <input
            id={`${id}-title`}
            className={styles.input}
            value={draft.title}
            maxLength={MAX_TITLE}
            autoComplete="off"
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          />
        </div>
        {!isOwner && <p className={styles.muted}>Zajednička stavka, dodao {item.ownerName}.</p>}
        <ItemFields
          value={draft}
          onChange={(details) => {
            setDraft({ ...draft, ...details });
            // Novi datum određuje i dan ponavljanja, a bez datuma nema ponavljanja.
            if (repeat && details.dueDate !== draft.dueDate) {
              setRepeat(details.dueDate ? { ...repeat, monthDay: null } : null);
            }
          }}
          canSetPrivate={isOwner}
        />
        {isOwner && !series && item.status === "open" && (
          <div>
            <RepeatField value={repeat} firstDay={firstDay} onChange={chooseRepeat} />
            {rule && nextDay && rule.weekdays?.length !== 0 && (!rule.endsOn || nextDay <= rule.endsOn) && (
              <p className={styles.preview}>Ova ostaje na svom datumu, a sledeća je {formatDay(nextDay, today)}.</p>
            )}
          </div>
        )}
        <div className={styles.field}>
          <label htmlFor={`${id}-note`}>Beleška</label>
          <textarea
            id={`${id}-note`}
            className={styles.input}
            rows={4}
            maxLength={MAX_NOTE}
            value={draft.note}
            onChange={(event) => setDraft({ ...draft, note: event.target.value })}
          />
        </div>
        {series && (
          <p className={styles.muted}>
            {describeRule(series, today)}. Izmena, „Odustajem“ i „Obriši“ važe samo za ovaj termin.
          </p>
        )}
        {isDirty ? (
          <div className={styles.saveBar}>
            <p role="alert" className={styles.error}>
              {error}
            </p>
            <button type="submit" className="button" disabled={pending}>
              {pending ? "Čuvam…" : series ? "Sačuvaj samo ovaj termin" : "Sačuvaj"}
            </button>
            {series && (
              <button
                type="button"
                className="button secondary"
                title="Menja sve osim datuma i na svim narednim otvorenim terminima"
                disabled={pending}
                onClick={saveFollowing}
              >
                Sačuvaj za ovaj i naredne
              </button>
            )}
          </div>
        ) : (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.buttonRow}>
          {item.status === "open" ? (
            <button
              type="button"
              className="button secondary"
              title="Sklanja iz plana, a ostaje među zatvorenima"
              disabled={pending || isDirty}
              onClick={() => setStatus("dropped", `Odustao: ${item.title}`)}
            >
              {item.kind === "decision" ? "Odustajem od odluke" : "Odustajem od obaveze"}
            </button>
          ) : (
            <button
              type="button"
              className="button secondary"
              title="Ponovo otvara ovu stavku"
              disabled={pending || isDirty}
              onClick={() => setStatus("open", `Ponovo otvoreno: ${item.title}`)}
            >
              Vrati u plan
            </button>
          )}
          {isOwner && <ConfirmButton
            label="Obriši"
            confirmLabel="Obriši zauvek?"
            hint="Briše zauvek, traži još jedan dodir"
            disabled={pending}
            onConfirm={() =>
              run(() => deleteItem(item.id), {
                onError: setError,
                onSuccess: () => {
                  showToast({ message: "Obrisano." });
                  onClose();
                },
              })
            }
          />}
        </div>
        {series && occurrenceDate && isOwner && (
          <ConfirmButton
            label="Prekini ponavljanje"
            confirmLabel="Obriši sve naredne termine?"
            hint="Ovaj termin ostaje, a naredni otvoreni se brišu"
            disabled={pending}
            onConfirm={() =>
              run(() => stopSeries(series.id, occurrenceDate), {
                onError: setError,
                onSuccess: () => {
                  showToast({ message: `Više se ne ponavlja: ${item.title}` });
                  onClose();
                },
              })
            }
          />
        )}
      </form>
    </Sheet>
  );
}
