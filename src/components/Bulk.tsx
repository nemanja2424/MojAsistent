"use client";

import { CalendarDays, Check, Ellipsis, ListChecks, Tag, X } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  bulkDelete, bulkMove, bulkSetDates, bulkSetAreas, bulkSetPrivate, bulkSetStatus,
} from "@/actions/bulk";
import { addDays, formatDay, formatShortDay, startOfWeek, type Day } from "@/lib/day";
import type { ActionResult, Item } from "@/lib/types";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton, DateField } from "./fields";
import { Sheet } from "./Sheet";
import styles from "./bulk.module.css";
import ui from "./ui.module.css";

type Bulk = {
  isActive: boolean;
  isSelected: (id: string) => boolean;
  toggle: (id: string) => void;
  /** Označava sve date stavke, ili ih skida ako su već sve označene. */
  toggleAll: (ids: string[]) => void;
};

const BulkContext = createContext<Bulk | null>(null);

/** null na stranama koje nemaju grupne akcije. */
export const useBulk = () => useContext(BulkContext);

const countItems = (count: number) => {
  const last = count % 10;
  const isTeen = count % 100 > 10 && count % 100 < 15;
  if (last === 1 && !isTeen) return `${count} stavka`;
  return last >= 2 && last <= 4 && !isTeen ? `${count} stavke` : `${count} stavki`;
};

export function BulkProvider({
  items,
  selectIds,
  filter,
  children,
}: {
  /** Sve stavke na ekranu koje mogu da se izaberu. */
  items: Item[];
  /** Stavke koje označava „Izaberi sve“. */
  selectIds: string[];
  /** Stoji levo od dugmeta „Izaberi više“. */
  filter?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [isActive, setIsActive] = useState(false);
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  // Akcija nikad ne dira stavku koju je filter u međuvremenu sklonio sa ekrana.
  const selected = useMemo(() => items.filter((item) => ids.has(item.id)), [items, ids]);

  const stop = () => {
    setIsActive(false);
    setIds(new Set());
  };

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      event.preventDefault(); // javlja `closeTop` da je nešto zatvoreno
      setIsActive(false);
      setIds(new Set());
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isActive]);

  const bulk = useMemo<Bulk>(
    () => ({
      isActive,
      isSelected: (id) => ids.has(id),
      toggle: (id) =>
        setIds((current) => {
          const next = new Set(current);
          if (!next.delete(id)) next.add(id);
          return next;
        }),
      toggleAll: (all) =>
        setIds((current) => {
          const next = new Set(current);
          const hasAll = all.every((id) => next.has(id));
          for (const id of all) {
            if (hasAll) next.delete(id);
            else next.add(id);
          }
          return next;
        }),
    }),
    [isActive, ids],
  );

  return (
    <BulkContext value={bulk}>
      {(filter || items.length > 0) && (
        <div className={styles.tools}>
          {filter}
          {items.length === 0 ? null : isActive ? (
            <SelectAll ids={selectIds} label="sve na strani" text="Izaberi sve" />
          ) : (
            <button
              id="izaberi-vise"
              type="button"
              className={styles.toolButton}
              title="Završi, pomeri ili obriši više stavki odjednom"
              onClick={() => setIsActive(true)}
            >
              <ListChecks size={20} aria-hidden="true" />
              Izaberi više
            </button>
          )}
        </div>
      )}
      {children}
      {isActive && <BulkBar selected={selected} onStop={stop} />}
    </BulkContext>
  );
}

/** Vidi se samo dok traje izbor. */
export function SelectAll({ ids, label, text = "Izaberi grupu" }: { ids: string[]; label: string; text?: string }) {
  const bulk = useBulk();
  if (!bulk?.isActive) return null;
  const hasAll = ids.every(bulk.isSelected);
  return (
    <button
      type="button"
      className={styles.toolButton}
      aria-label={`${hasAll ? "Poništi izbor" : "Izaberi"}: ${label}`}
      onClick={() => bulk.toggleAll(ids)}
    >
      {hasAll ? "Poništi" : text}
    </button>
  );
}

function BulkBar({ selected, onStop }: { selected: Item[]; onStop: () => void }) {
  const { today, user, areas, showToast } = useApp();
  const { pending, run } = useAction();
  const [panel, setPanel] = useState<"date" | "area" | "more" | null>(null);
  const [day, setDay] = useState<Day | null>(null);

  const ids = selected.map((item) => item.id);
  const own = selected.filter((item) => item.ownerId === user.id);
  const isEmpty = selected.length === 0;
  const count = countItems(selected.length);

  const apply = (action: () => Promise<ActionResult>, message: string, undo?: () => Promise<ActionResult>) =>
    run(action, {
      onSuccess: () => {
        showToast({ message, undo });
        setPanel(null);
        onStop();
      },
    });

  const setStatus = (status: "done" | "dropped", message: string) =>
    apply(() => bulkSetStatus(ids, status), `${message}: ${count}`, () => bulkSetStatus(ids, "open"));

  const move = (to: Day | null) => {
    const before = selected.map(({ id, dueDate, dueTime, endTime }) => ({ id, dueDate, dueTime, endTime }));
    apply(
      () => bulkMove(ids, to),
      `${count}: ${to ? formatDay(to, today) : "bez datuma"}`,
      () => bulkSetDates(before),
    );
  };

  const setArea = (areaId: string | null, name: string) => {
    const before = selected.map((item) => ({ id: item.id, areaId: item.areaId }));
    apply(
      () => bulkSetAreas(ids.map((id) => ({ id, areaId }))),
      `${count}: ${name}`,
      () => bulkSetAreas(before),
    );
  };

  const toShare = own.filter((item) => item.isPrivate).map((item) => item.id);
  const toHide = own.filter((item) => !item.isPrivate).map((item) => item.id);
  const setPrivate = (changed: string[], isPrivate: boolean) =>
    apply(
      () => bulkSetPrivate(changed, isPrivate),
      `${isPrivate ? "Sada privatno" : "Sada zajedničko"}: ${countItems(changed.length)}`,
      () => bulkSetPrivate(changed, !isPrivate),
    );

  const nextMonday = addDays(startOfWeek(today), 7);
  const quickDays = [
    { label: "Danas", day: today },
    { label: "Sutra", day: addDays(today, 1) },
    ...(nextMonday === addDays(today, 1) ? [] : [{ label: "Sledeći ponedeljak", day: nextMonday }]),
  ];

  return (
    <>
      <div className={styles.bar} role="toolbar" aria-label="Akcije za izabrane stavke" data-bulk-bar>
        <div className={styles.barTop}>
          <p role="status">{isEmpty ? "Dodirni stavke koje želiš" : `Izabrano: ${count}`}</p>
          <button type="button" className={ui.iconButton} aria-label="Prekini izbor" title="Prekini izbor" onClick={onStop}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.barActions}>
          <button type="button" disabled={isEmpty || pending} onClick={() => setStatus("done", "Završeno")}>
            <Check size={24} aria-hidden="true" />
            Završi
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            disabled={isEmpty || pending}
            onClick={() => {
              setDay(null);
              setPanel("date");
            }}
          >
            <CalendarDays size={24} aria-hidden="true" />
            Pomeri
          </button>
          <button type="button" aria-haspopup="dialog" disabled={isEmpty || pending} onClick={() => setPanel("area")}>
            <Tag size={24} aria-hidden="true" />
            Oblast
          </button>
          <button type="button" aria-haspopup="dialog" disabled={isEmpty || pending} onClick={() => setPanel("more")}>
            <Ellipsis size={24} aria-hidden="true" />
            Još
          </button>
        </div>
      </div>

      {panel === "date" && (
        <Sheet title={`Pomeri: ${count}`} isDirty={false} onClose={() => setPanel(null)}>
          <div className={ui.form}>
            {quickDays.map((option) => (
              <button
                key={option.label}
                type="button"
                className={styles.option}
                disabled={pending}
                onClick={() => move(option.day)}
              >
                {option.label}
                <span>{formatShortDay(option.day, today)}</span>
              </button>
            ))}
            <div className={ui.pickers}>
              <DateField
                label="Datum"
                value={day}
                display={day ? formatDay(day, today) : "Izaberi drugi datum"}
                onChange={setDay}
              />
            </div>
            {day && (
              <button type="button" className="button" disabled={pending} onClick={() => move(day)}>
                Pomeri na {formatShortDay(day, today)}
              </button>
            )}
            <button type="button" className={styles.option} disabled={pending} onClick={() => move(null)}>
              Bez datuma
              <span>uklanja i vreme</span>
            </button>
          </div>
        </Sheet>
      )}

      {panel === "area" && (
        <Sheet title={`Oblast: ${count}`} isDirty={false} onClose={() => setPanel(null)}>
          <div className={ui.form}>
            {areas
              .filter((area) => !area.archived)
              .map((area) => (
                <button
                  key={area.id}
                  type="button"
                  className={styles.option}
                  disabled={pending}
                  onClick={() => setArea(area.id, area.name)}
                >
                  {area.name}
                  {area.isPrivate && <span>privatna</span>}
                </button>
              ))}
            <button type="button" className={styles.option} disabled={pending} onClick={() => setArea(null, "bez oblasti")}>
              Bez oblasti
            </button>
          </div>
        </Sheet>
      )}

      {panel === "more" && (
        <Sheet title={`Izabrano: ${count}`} isDirty={false} onClose={() => setPanel(null)}>
          <div className={ui.form}>
            <button
              type="button"
              className={styles.option}
              title="Sklanja iz plana, a ostaje među zatvorenima"
              disabled={pending}
              onClick={() => setStatus("dropped", "Odustao")}
            >
              Odustajem
            </button>
            {toShare.length > 0 && (
              <button type="button" className={styles.option} disabled={pending} onClick={() => setPrivate(toShare, false)}>
                Učini zajedničkim
                <span>{countItems(toShare.length)}</span>
              </button>
            )}
            {toHide.length > 0 && (
              <button type="button" className={styles.option} disabled={pending} onClick={() => setPrivate(toHide, true)}>
                Učini privatnim
                <span>{countItems(toHide.length)}</span>
              </button>
            )}
            {own.length > 0 && (
              <ConfirmButton
                label={`Obriši (${own.length})`}
                confirmLabel={`Obriši zauvek: ${countItems(own.length)}?`}
                hint="Briše zauvek, traži još jedan dodir"
                disabled={pending}
                onConfirm={() =>
                  apply(() => bulkDelete(own.map((item) => item.id)), `Obrisano: ${countItems(own.length)}`)
                }
              />
            )}
            {own.length < selected.length && (
              <p className={ui.muted}>
                Privatnost i brisanje važe samo za stavke koje si ti dodao ({own.length} od {selected.length}).
              </p>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
