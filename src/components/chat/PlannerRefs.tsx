"use client";

import { ChevronRight, ListChecks } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState, useTransition } from "react";
import { openRef } from "@/actions/planner";
import { formatShortDay } from "@/lib/day";
import { groupRefs, splitByRefs, type RefGroup, type ShownRef } from "@/lib/planner-refs";
import type { ChatMessage, Habit, Item, Reminder } from "@/lib/types";
import { useApp } from "../AppProvider";
import { HabitSheet } from "../HabitSheet";
import { ItemSheet } from "../ItemSheet";
import { ReminderSheet } from "../ReminderSheet";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import styles from "./refs.module.css";

type Refs = {
  groups: RefGroup[];
  /** Jedna se odmah otvara, a kad ih je više, prvo se bira. */
  open: (refs: ShownRef[], title?: string) => void;
};
const RefsContext = createContext<Refs>({ groups: [], open: () => {} });
export const usePlannerRefs = () => useContext(RefsContext);

/** Obaveze, navike i chatovi koje je Rajka našla bilo gde u ovom chatu otvaraju se preko razgovora. */
export function PlannerRefs({ messages, children }: { messages: ChatMessage[]; children: React.ReactNode }) {
  const { showToast } = useApp();
  const router = useRouter();
  const [isOpening, start] = useTransition();
  const [list, setList] = useState<{ title: string; refs: ShownRef[] } | null>(null);
  const [opened, setOpened] = useState<{ item: Item } | { habit: Habit } | { reminder: Reminder } | null>(null);
  // Skorašnji odgovori prvi, jer imaju novije stanje.
  const groups = useMemo(() => groupRefs(messages.toReversed().flatMap(({ refs }) => refs)), [messages]);

  const openOne = useCallback(
    ({ kind, id, messageId }: ShownRef) => {
      if (kind === "chat") {
        setList(null);
        return router.push(`/agent?chat=${id}${messageId ? `&poruka=${messageId}` : ""}`);
      }
      start(async () => {
        const result = await openRef(kind, id).catch(() => ({ error: "Nije otvoreno. Proveri vezu, pa pokušaj ponovo." }));
        if ("error" in result) showToast({ message: result.error });
        else setOpened(result);
      });
    },
    [showToast, router],
  );
  const open = useCallback(
    (refs: ShownRef[], title?: string) => {
      if (refs.length === 1 && !title) openOne(refs[0]);
      else setList({ title: title ?? "Koju otvaraš?", refs });
    },
    [openOne],
  );
  const value = useMemo(() => ({ groups, open }), [groups, open]);
  const close = () => setOpened(null);

  return (
    <RefsContext value={value}>
      {children}
      {list && (
        <Sheet title={list.title} isDirty={false} onClose={() => setList(null)}>
          <ul className={ui.list} aria-busy={isOpening}>
            {list.refs.map((ref) => (
              <li key={`${ref.kind}-${ref.id}`} className={ui.item}>
                <RefRow shown={ref} onOpen={() => openOne(ref)} />
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {opened && "item" in opened && <ItemSheet item={opened.item} onClose={close} />}
      {opened && "habit" in opened && <HabitSheet habit={opened.habit} onClose={close} />}
      {opened && "reminder" in opened && <ReminderSheet reminder={opened.reminder} onClose={close} />}
    </RefsContext>
  );
}

function RefRow({ shown: { kind, title, day, status }, onOpen }: { shown: ShownRef; onOpen: () => void }) {
  const { today } = useApp();
  const details =
    kind === "chat"
      ? `Chat · ${day ? formatShortDay(day, today) : ""}`
      : kind === "habit"
      ? "Navika"
      : kind === "reminder"
      ? ["Podsetnik", day && formatShortDay(day, today)].filter(Boolean).join(" · ")
      : [day ? formatShortDay(day, today) : "Bez datuma", status === "done" ? "završeno" : status === "dropped" ? "otkazano" : day && day < today ? "kasni" : ""].filter(Boolean).join(" · ");
  return (
    <button type="button" className={styles.row} aria-haspopup="dialog" onClick={onOpen}>
      <span>
        <strong>{title}</strong>
        <small>{details}</small>
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

/** Naziv koji se dodiruje. Nije pravo dugme, jer se dugme u rečenici ne prelama u novi red. */
export function RefLink({ groups, children }: { groups: RefGroup[]; children: React.ReactNode }) {
  const { open } = usePlannerRefs();
  const act = () => open(groups.flatMap(({ refs }) => refs));
  return (
    <span
      role="button"
      tabIndex={0}
      data-ref=""
      aria-haspopup="dialog"
      className={styles.link}
      onClick={act}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        act();
      }}
    >
      {children}
    </span>
  );
}

/** Tekst iz prikaza u kome se nazivi dodiruju. `isName` je mesto na kome stoji samo naziv, kao naslov kartice. */
export function RefText({ text, isName = false }: { text: string; isName?: boolean }) {
  const { groups } = usePlannerRefs();
  const pieces = splitByRefs(text, groups, isName);
  if (!pieces.some(({ groups: named }) => named.length > 0)) return text;
  return (
    <span>
      {pieces.map(({ text: part, groups: named }, index) => (named.length > 0 ? <RefLink key={index} groups={named}>{part}</RefLink> : part))}
    </span>
  );
}

/** Ispod odgovora: šta je Rajka pogledala. Dodir otvara sve što je našla. */
export function Looked({ message: { info, refs } }: { message: ChatMessage }) {
  const { open } = usePlannerRefs();
  const looks = info?.looks ?? [];
  if (looks.length === 0) return null;
  const content = (
    <>
      <ListChecks size={16} aria-hidden="true" />
      <span>
        <span className={ui.srOnly}>Rajka je pogledala: </span>
        {looks.join(" · ")}
      </span>
    </>
  );
  if (refs.length === 0) return <p className={styles.looked}>{content}</p>;
  return (
    <button type="button" className={styles.looked} aria-haspopup="dialog" onClick={() => open(refs, "Šta je Rajka našla")}>
      {content}
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  );
}
