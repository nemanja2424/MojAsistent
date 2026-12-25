"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { formatDay } from "@/lib/day";
import {
  CHOICES, countFilters, EMPTY_FILTERS, NO_AREA, searchHref, type ChoiceName, type SearchFilters,
} from "@/lib/search";
import { MAX_SEARCH } from "@/lib/validation";
import { useApp } from "./AppProvider";
import { DateField } from "./fields";
import styles from "./search.module.css";
import ui from "./ui.module.css";

const DELAY = 250;

/** Traži dok se kuca. Tekst i filteri su u adresi, pa ostaju i posle povratka na stranicu. */
export function SearchForm({
  query,
  filters: saved,
  people,
}: {
  query: string;
  filters: SearchFilters;
  people: { id: string; name: string }[];
}) {
  const { today, areas } = useApp();
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [text, setText] = useState(query);
  const [filters, setFilters] = useState(saved);
  const [open, setOpen] = useState(true);
  const [pending, start] = useTransition();
  const count = countFilters(filters);

  useEffect(() => {
    input.current?.focus();
    return () => clearTimeout(timer.current);
  }, []);

  const search = (value: string, next: SearchFilters) => {
    clearTimeout(timer.current);
    start(() => router.replace(searchHref(value.trim(), next), { scroll: false }));
  };
  const change = (patch: Partial<SearchFilters>) => {
    const next = { ...filters, ...patch };
    if (next.datum !== "period") next.od = next.do = "";
    setFilters(next);
    search(text, next);
  };

  const select = (name: keyof SearchFilters, empty: string, options: { value: string; label: string }[]) => (
    <select
      key={name}
      className={styles.filter}
      aria-label={empty}
      title={empty}
      data-on={filters[name] ? "" : undefined}
      value={filters[name]}
      onChange={(event) => change({ [name]: event.target.value })}
    >
      <option value="">{!filters[name] ? empty : name === "redosled" ? "Uobičajen redosled" : `${empty}: sve`}</option>
      {options.map(({ value, label }) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
  const choice = (name: ChoiceName) => select(name, CHOICES[name].empty, CHOICES[name].options);

  return (
    <form
      role="search"
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        search(text, filters);
        input.current?.blur(); // sklanja tastaturu, da se vide rezultati
      }}
    >
      <div className={styles.top}>
        <input
          ref={input}
          type="search"
          className={ui.input}
          aria-label="Pretraga"
          aria-busy={pending}
          placeholder="Naziv, beleška ili oblast"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={MAX_SEARCH}
          value={text}
          onChange={(event) => {
            const { value } = event.target;
            setText(value);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => search(value, filters), DELAY);
          }}
        />
        <button
          type="button"
          className={ui.chip}
          aria-expanded={open}
          aria-controls={id}
          title={open ? "Sakrij filtere" : "Prikaži filtere"}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal size={20} aria-hidden="true" />
          Filteri{count > 0 && ` (${count})`}
        </button>
      </div>
      <div id={id} className={styles.panel} hidden={!open}>
        <div className={ui.chips} role="group" aria-label="Filteri">
          {choice("status")}
          {choice("datum")}
          {select("oblast", "Oblast", [
            ...areas.map((area) => ({ value: area.id, label: area.archived ? `${area.name} (arhivirana)` : area.name })),
            { value: NO_AREA, label: "Bez oblasti" },
          ])}
          {choice("vrsta")}
          {choice("prikaz")}
          {people.length > 1 && select("dodao", "Ko je dodao", people.map(({ id: value, name }) => ({ value, label: name })))}
          {choice("ponavljanje")}
          {choice("beleska")}
          {choice("redosled")}
        </div>
        {filters.datum === "period" && (
          <div className={ui.pickers}>
            <DateField
              label="Od"
              value={filters.od || null}
              display={filters.od ? formatDay(filters.od, today) : "Od početka"}
              onChange={(day) => change({ od: day ?? "" })}
            />
            <DateField
              label="Do"
              value={filters.do || null}
              display={filters.do ? formatDay(filters.do, today) : "Bez kraja"}
              onChange={(day) => change({ do: day ?? "" })}
            />
          </div>
        )}
        {Object.values(filters).some(Boolean) && (
          <button type="button" className={`${ui.textButton} ${styles.clear}`} onClick={() => change(EMPTY_FILTERS)}>
            <X size={18} aria-hidden="true" />
            Obriši filtere
          </button>
        )}
      </div>
    </form>
  );
}
