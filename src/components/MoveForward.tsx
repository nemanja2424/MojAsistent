"use client";

import { bulkSetDates } from "@/actions/bulk";
import type { Day } from "@/lib/day";
import { moveForward } from "@/lib/plan";
import type { Item } from "@/lib/types";
import { useAction, useApp } from "./AppProvider";
import styles from "./plan.module.css";
import ui from "./ui.module.css";

/** Prebacuje sve nezavršene obaveze na isti dan u nedelji, od dana `from` pa nadalje. */
export function MoveForward({ items, from, label }: { items: Item[]; from: Day; label: string }) {
  const { dayEndsAt, showToast } = useApp();
  const { pending, run } = useAction();
  // Stalna obaveza ionako dolazi ponovo, pa bi se prebacivanjem duplirala.
  const movable = items.filter((item) => !item.series);
  if (movable.length === 0) return null;

  return (
    <div className={styles.leftovers}>
      <button
        type="button"
        className="button secondary"
        disabled={pending}
        onClick={() =>
          run(() => bulkSetDates(moveForward(movable, from, dayEndsAt)), {
            onSuccess: () =>
              showToast({
                message: `Prebačeno: ${movable.length}`,
                undo: () =>
                  bulkSetDates(movable.map(({ id, dueDate, dueTime, endTime }) => ({ id, dueDate, dueTime, endTime }))),
              }),
          })
        }
      >
        {label} ({movable.length})
      </button>
      <p className={ui.muted}>
        Svaka ostaje na istom danu u nedelji.
        {movable.length < items.length && " Stalne obaveze se ne prebacuju, jer ionako dolaze ponovo."}
      </p>
    </div>
  );
}
