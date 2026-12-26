"use client";

import { useId } from "react";
import { formatDay } from "@/lib/day";
import { CHOICES, EMPTY_FILTERS, NO_AREA, type ChoiceName, type SearchFilters } from "@/lib/search";
import { useApp } from "./AppProvider";
import { DateField } from "./fields";
import styles from "./search.module.css";
import { Sheet } from "./Sheet";
import ui from "./ui.module.css";

type Option = { value: string; label: string };

/** Filteri za obaveze. Važe odmah, pa dugme na dnu samo zatvara prozor i kaže koliko je nađeno. */
export function FilterSheet({
  filters,
  people,
  count,
  onChange,
  onClose,
}: {
  filters: SearchFilters;
  people: { id: string; name: string }[];
  /** Tekst na dugmetu, npr. „Prikaži (12)“. */
  count: string;
  onChange: (patch: Partial<SearchFilters>) => void;
  onClose: () => void;
}) {
  const { today, areas } = useApp();
  const id = useId();
  const select = (name: keyof SearchFilters, label: string, options: Option[], all = "Sve") => (
    <div className={ui.picker}>
      <label htmlFor={`${id}-${name}`} className={`${ui.pickerLabel} ${ui.wideLabel}`}>
        {label}
      </label>
      <select id={`${id}-${name}`} value={filters[name]} onChange={(event) => onChange({ [name]: event.target.value })}>
        <option value="">{all}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
  const choice = (name: ChoiceName, all?: string) => select(name, CHOICES[name].empty, CHOICES[name].options, all);

  return (
    <Sheet title="Filteri" isDirty={false} onClose={onClose}>
      <div className={ui.form}>
        <div className={`${ui.pickers} ${styles.filters}`}>
          {choice("status")}
          {choice("datum", "Bilo kad")}
          {filters.datum === "period" && (
            <>
              <DateField
                label="Od"
                value={filters.od || null}
                display={filters.od ? formatDay(filters.od, today) : "Od početka"}
                onChange={(day) => onChange({ od: day ?? "" })}
              />
              <DateField
                label="Do"
                value={filters.do || null}
                display={filters.do ? formatDay(filters.do, today) : "Bez kraja"}
                onChange={(day) => onChange({ do: day ?? "" })}
              />
            </>
          )}
          {select("oblast", "Oblast", [
            ...areas.map((area) => ({ value: area.id, label: area.archived ? `${area.name} (arhivirana)` : area.name })),
            { value: NO_AREA, label: "Bez oblasti" },
          ])}
          {choice("vrsta")}
          {choice("prikaz")}
          {people.length > 1 && select("dodao", "Dodao", people.map(({ id: value, name }) => ({ value, label: name })), "Svi")}
          {choice("ponavljanje")}
          {choice("beleska")}
          {choice("redosled", "Uobičajen")}
        </div>
        <div className={ui.saveBar}>
          <div className={ui.buttonRow}>
            <button type="button" className="button secondary" disabled={!Object.values(filters).some(Boolean)} onClick={() => onChange(EMPTY_FILTERS)}>
              Obriši filtere
            </button>
            <button type="button" className="button" onClick={onClose}>
              {count}
            </button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
