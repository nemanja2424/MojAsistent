"use client";

import { AppWindow, Brain, ChevronRight, Clock, LoaderCircle, MessageCircle, Plus, Repeat, Search, SlidersHorizontal, Tag, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { formatShortDay } from "@/lib/day";
import type { Found, FoundRow } from "@/lib/find";
import {
  activeFilters, countFilters, EMPTY_FILTERS, MIN_QUERY, searchHref, SHORTCUTS, WHERE, type SearchFilters, type Where,
} from "@/lib/search";
import { MAX_SEARCH } from "@/lib/validation";
import { useApp } from "./AppProvider";
import { EmptyState } from "./EmptyState";
import { ItemRow } from "./ItemRow";
import { Marked } from "./Marked";
import type { AppIcon } from "./RajkaIcon";
import { ReminderRow } from "./ReminderRow";
import { FilterSheet } from "./SearchFilters";
import styles from "./search.module.css";
import { Section } from "./Section";
import ui from "./ui.module.css";
import { useRecentSearches } from "./useRecentSearches";

const DELAY = 250;
/** Koliko se iz svakog dela vidi dok se traži svuda. */
const PREVIEW = { obaveze: 5, podsetnici: 3, navike: 3, rajka: 3, strane: 4 };

/** Šta se nudi da se doda kad pretraga ništa ne nađe. */
const ADDS = {
  "": { what: "one", label: "Dodaj obavezu" },
  obaveze: { what: "one", label: "Dodaj obavezu" },
  podsetnici: { what: "reminder", label: "Dodaj podsetnik" },
  navike: { what: "habit", label: "Dodaj naviku" },
  rajka: null,
  strane: null,
} as const;

type State = { where: Where; filters: SearchFilters };
type Props = State & {
  query: string;
  /** null dok nema šta da se traži. */
  found: Found | null;
  /** Najviše obaveza koliko upit vraća. */
  limit: number;
  people: { id: string; name: string }[];
};

/** Traži dok se kuca. Sve izabrano je u adresi, pa ostaje i posle povratka sa rezultata. */
export function SearchView({ query, where: savedWhere, filters: savedFilters, found, limit, people }: Props) {
  const { today, areas, user, startAdding } = useApp();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [text, setText] = useState(query);
  const [{ where, filters }, showNow] = useOptimistic<State>({ where: savedWhere, filters: savedFilters });
  const [pending, start] = useTransition();
  const [isFiltering, setIsFiltering] = useState(false);
  const { recent, remember, forget } = useRecentSearches(user.id);
  /** Posle povratka sa rezultata tastatura ne treba da ga pokrije. */
  const [opensKeyboard] = useState(found === null);

  useEffect(() => {
    if (opensKeyboard) input.current?.focus();
    return () => clearTimeout(timer.current);
  }, [opensKeyboard]);

  const go = (next: Partial<State> & { text?: string }) => {
    clearTimeout(timer.current);
    if (next.text !== undefined) setText(next.text);
    const state = { where: next.where ?? where, filters: next.filters ?? filters };
    start(() => {
      showNow(state);
      router.replace(searchHref((next.text ?? text).trim(), state.filters, state.where), { scroll: false });
    });
  };
  const goTo = (next: Where) => {
    go({ where: next, filters: next === "obaveze" ? filters : EMPTY_FILTERS });
    window.scrollTo({ top: 0 });
  };
  const change = (patch: Partial<SearchFilters>) => {
    const next = { ...filters, ...patch };
    if (next.datum !== "period") next.od = next.do = "";
    go({ where: "obaveze", filters: next });
  };

  const active = activeFilters(filters, { areas, people });
  const count = countFilters(filters);
  const hasFilters = where === "" || where === "obaveze";
  const add = ADDS[savedWhere];

  return (
    <>
      <form
        role="search"
        className={styles.bar}
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim().length >= MIN_QUERY) remember(text.trim());
          go({});
          input.current?.blur(); // sklanja tastaturu, da se vide rezultati
        }}
      >
        <div className={styles.top}>
          <div className={styles.box}>
            {pending ? <LoaderCircle size={20} className={styles.spin} aria-hidden="true" /> : <Search size={20} aria-hidden="true" />}
            <input
              ref={input}
              type="search"
              data-search
              className={ui.input}
              aria-label="Pretraži celu aplikaciju"
              aria-busy={pending}
              placeholder="Šta tražiš?"
              autoComplete="off"
              enterKeyHint="search"
              maxLength={MAX_SEARCH}
              value={text}
              onChange={(event) => {
                const { value } = event.target;
                setText(value);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => go({ text: value }), DELAY);
              }}
            />
            {text && (
              <button
                type="button"
                className={ui.iconButton}
                aria-label="Obriši tekst"
                title="Obriši tekst"
                onClick={() => {
                  go({ text: "" });
                  input.current?.focus();
                }}
              >
                <X size={20} aria-hidden="true" />
              </button>
            )}
          </div>
          {hasFilters && (
            <button
              type="button"
              className={`${ui.chip} ${styles.filterButton}`}
              data-on={count > 0 || undefined}
              aria-haspopup="dialog"
              aria-label={count > 0 ? `Filteri, uključeno ${count}` : "Filteri za obaveze"}
              title="Filteri za obaveze"
              onClick={() => setIsFiltering(true)}
            >
              <SlidersHorizontal size={20} aria-hidden="true" />
              {count > 0 && <span>{count}</span>}
            </button>
          )}
        </div>
        <div className={styles.tabs} role="group" aria-label="Gde se traži">
          {WHERE.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={where === value} onClick={() => goTo(value)}>
              {label}
            </button>
          ))}
        </div>
      </form>

      {active.length > 0 && (
        <div className={styles.active} role="group" aria-label="Uključeni filteri">
          {active.map(({ name, label }) => {
            const { od, do: until } = filters;
            const shown =
              name === "datum" && filters.datum === "period" && (od || until)
                ? [od && `od ${formatShortDay(od, today)}`, until && `do ${formatShortDay(until, today)}`].filter(Boolean).join(" ")
                : label;
            return (
              <button key={name} type="button" className={ui.chip} title="Skloni filter" aria-label={`Skloni filter: ${shown}`} onClick={() => change({ [name]: "" })}>
                {shown}
                <X size={16} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      <div
        className={styles.results}
        data-pending={pending || undefined}
        // Pretraga se pamti tek kad je nešto iz nje i otvoreno.
        onClickCapture={(event) => {
          if (found && query.length >= MIN_QUERY && (event.target as Element).closest("li")) remember(query);
        }}
      >
        {found ? (
          <Results
            found={found}
            query={query}
            where={savedWhere}
            limit={limit}
            isFiltered={count > 0}
            onWhere={goTo}
            onArea={(id) => go({ text: "", where: "obaveze", filters: { ...EMPTY_FILTERS, oblast: id } })}
            onClear={() => change(EMPTY_FILTERS)}
          />
        ) : (
          <>
            {recent.length > 0 && (
              <section className={ui.section}>
                <div className={ui.sectionHeader}>
                  <h2>Nedavno</h2>
                  <button type="button" className={ui.textButton} aria-label="Obriši nedavne pretrage" onClick={forget}>
                    Obriši
                  </button>
                </div>
                <div className={ui.chips}>
                  {recent.map((one) => (
                    <button key={one} type="button" className={ui.chip} onClick={() => go({ text: one })}>
                      <Clock size={16} aria-hidden="true" />
                      <span className={ui.chipText}>{one}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            <section className={ui.section}>
              <div className={ui.sectionHeader}>
                <h2>Obaveze na jedan dodir</h2>
              </div>
              <div className={ui.chips}>
                {SHORTCUTS.map(({ label, filters: wanted }) => (
                  <button key={label} type="button" className={ui.chip} onClick={() => go({ where: "obaveze", filters: { ...EMPTY_FILTERS, ...wanted } })}>
                    {label}
                  </button>
                ))}
              </div>
            </section>
            <p className={styles.hint}>
              Traži se svuda: obaveze i beleške, podsetnici, navike, razgovori sa Rajkom, ono što pamti o tebi, strane i podešavanja. Kvačice i pismo nisu važni.
            </p>
          </>
        )}
        {found && isEmpty(found) && !Object.values(savedFilters).some(Boolean) && query && add && (
          <button
            type="button"
            className={`${ui.chip} ${styles.add}`}
            aria-haspopup="dialog"
            onClick={() => startAdding({ what: add.what, text: query })}
          >
            <Plus size={18} aria-hidden="true" />
            <span>{`${add.label} „${query}“`}</span>
          </button>
        )}
      </div>

      {isFiltering && (
        <FilterSheet
          filters={filters}
          people={people}
          count={pending ? "Tražim…" : found && savedWhere === "obaveze" ? `Prikaži (${countText(found.tasks.list.length, limit)})` : "Prikaži"}
          onChange={change}
          onClose={() => setIsFiltering(false)}
        />
      )}
    </>
  );
}

const countText = (count: number, limit: number) => (count >= limit ? `${limit}+` : String(count));

const total = ({ tasks, reminders, habits, chats, memories, areas, places }: Found) =>
  tasks.list.length + reminders.list.length + habits.list.length + chats.list.length + memories.list.length + areas.list.length + places.length;
const isEmpty = (found: Found) => total(found) === 0;

function Results({
  found,
  query,
  where,
  limit,
  isFiltered,
  onWhere,
  onArea,
  onClear,
}: {
  found: Found;
  query: string;
  where: Where;
  limit: number;
  isFiltered: boolean;
  onWhere: (where: Where) => void;
  onArea: (id: string) => void;
  onClear: () => void;
}) {
  const { today, startAdding } = useApp();
  const { words, tasks, reminders, habits, chats, memories, areas, places, isPlaceFirst } = found;
  const isAll = where === "";

  if (isEmpty(found)) {
    return (
      <div role="status">
        <EmptyState
          title={query ? `Ništa za „${query}“` : "Ovde nema ničega"}
          text={isFiltered ? "Skloni neki filter ili probaj drugu reč." : query ? "Probaj kraću ili drugu reč." : "Ono što dodaš pojaviće se ovde."}
        />
        <div className={styles.emptyActions}>
          {isFiltered && (
            <button type="button" className={ui.chip} onClick={onClear}>
              Obriši filtere
            </button>
          )}
          {!isAll && query && (
            <button type="button" className={ui.chip} onClick={() => onWhere("")}>
              Traži svuda
            </button>
          )}
        </div>
      </div>
    );
  }

  /** Naslov, broj, i dugme za ostatak kad se vidi samo početak. */
  const group = <T,>(
    { title, to, list, isClose = false, max }: { title: string; to: Exclude<Where, "">; list: T[]; isClose?: boolean; max?: number },
    show: (one: T) => React.ReactNode,
  ) => {
    if (list.length === 0) return null;
    const shown = isAll ? list.slice(0, PREVIEW[to]) : list;
    return (
      <Section
        title={title}
        subtitle={isClose ? "slično" : countText(list.length, max ?? Infinity)}
        action={
          shown.length < list.length && (
            <button type="button" className={ui.textButton} aria-label={`Prikaži sve: ${title}`} onClick={() => onWhere(to)}>
              Prikaži sve
            </button>
          )
        }
      >
        {shown.map(show)}
      </Section>
    );
  };
  const row = ({ key, title, about, href }: FoundRow, Icon: AppIcon) => <ResultRow key={key} title={title} about={about} href={href} Icon={Icon} words={words} />;

  const placeGroup = group({ title: "Strane i podešavanja", to: "strane", list: places }, (place) => (
    <ResultRow
      key={`${place.title}-${place.href ?? place.add}`}
      title={place.title}
      about={place.about}
      href={place.href}
      onClick={place.add && (() => startAdding({ what: place.add }))}
      Icon={place.add ? Plus : AppWindow}
      words={words}
    />
  ));
  const item = (one: Found["tasks"]["list"][number]) => <ItemRow key={one.id} item={one} showDate moreCount={one.more || undefined} words={words} />;
  const open = tasks.list.filter(({ status }) => status === "open");

  return (
    <>
      <p role="status" className={ui.srOnly}>{`Pronađeno: ${total(found)}`}</p>
      {isPlaceFirst && placeGroup}
      {isAll ? (
        group({ title: "Obaveze", to: "obaveze", list: tasks.list, isClose: tasks.isClose, max: limit }, item)
      ) : (
        <>
          {tasks.list.length >= limit && <p className={styles.hint}>{`Prikazano je prvih ${limit}. Dodaj reč ili filter da suziš pretragu.`}</p>}
          {group({ title: "Otvoreno", to: "obaveze", list: open, isClose: tasks.isClose }, item)}
          {group({ title: "Zatvoreno", to: "obaveze", list: tasks.list.filter(({ status }) => status !== "open"), isClose: tasks.isClose }, item)}
        </>
      )}
      {group({ title: "Oblasti", to: "obaveze", list: areas.list, isClose: areas.isClose }, ({ id, name }) => (
        <ResultRow key={id} title={name} about="Sve obaveze iz ove oblasti" onClick={() => onArea(id)} Icon={Tag} words={words} />
      ))}
      {group({ title: "Podsetnici", to: "podsetnici", list: reminders.list, isClose: reminders.isClose }, (reminder) => (
        <ReminderRow key={reminder.id} reminder={reminder} today={today} isPast={reminder.isPast} showDate words={words} />
      ))}
      {group({ title: "Navike", to: "navike", list: habits.list, isClose: habits.isClose }, (habit) => row(habit, Repeat))}
      {group({ title: "Razgovori sa Rajkom", to: "rajka", list: chats.list, isClose: chats.isClose }, (chat) => (
        <ResultRow key={chat.key} title={chat.title} about={chat.about} note={formatShortDay(chat.day, today)} href={chat.href} Icon={MessageCircle} words={words} />
      ))}
      {group({ title: "Rajka zna o tebi", to: "rajka", list: memories.list, isClose: memories.isClose }, (memory) => row(memory, Brain))}
      {!isPlaceFirst && placeGroup}
    </>
  );
}

function ResultRow({
  title,
  about,
  note,
  href,
  onClick,
  Icon,
  words,
}: {
  title: string;
  about: string;
  /** Kratak podatak desno, npr. dan. */
  note?: string;
  /** Bez adrese dodir radi `onClick`. */
  href?: string;
  onClick?: () => void;
  Icon: AppIcon;
  words: string[];
}) {
  const content = (
    <>
      <Icon size={20} aria-hidden="true" />
      <span className={styles.text}>
        <span>
          <Marked text={title} words={words} />
        </span>
        {about && (
          <small>
            <Marked text={about} words={words} />
          </small>
        )}
      </span>
      {note ? <small className={styles.note}>{note}</small> : <ChevronRight size={18} aria-hidden="true" />}
    </>
  );
  return (
    <li className={ui.item}>
      {href ? (
        <Link href={href} prefetch={false} className={styles.row}>
          {content}
        </Link>
      ) : (
        <button type="button" className={styles.row} onClick={onClick}>
          {content}
        </button>
      )}
    </li>
  );
}
