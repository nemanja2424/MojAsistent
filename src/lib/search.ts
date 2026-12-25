import { addDays, endOfMonth, startOfWeek, type Day } from "./day";
import type { ItemKind, ItemStatus } from "./types";
import { isDay, isId } from "./validation";

// Filteri pretrage žive u adresi. Prazna vrednost znači da filter nije uključen.

type Option = { value: string; label: string };
export type ChoiceName = "status" | "datum" | "vrsta" | "prikaz" | "ponavljanje" | "beleska" | "redosled";
export type SearchFilters = Record<ChoiceName | "oblast" | "dodao" | "od" | "do", string>;

/** Prvi tekst se vidi kad filter nije uključen. */
export const CHOICES: Record<ChoiceName, { empty: string; options: Option[] }> = {
  status: {
    empty: "Status",
    options: [
      { value: "otvoreno", label: "Otvoreno" },
      { value: "zavrseno", label: "Završeno" },
      { value: "odustao", label: "Odustao" },
    ],
  },
  datum: {
    empty: "Datum",
    options: [
      { value: "proslo", label: "Pre današnjeg dana" },
      { value: "danas", label: "Danas" },
      { value: "sutra", label: "Sutra" },
      { value: "prosla-nedelja", label: "Prošle nedelje" },
      { value: "nedelja", label: "Ove nedelje" },
      { value: "sledeca-nedelja", label: "Sledeće nedelje" },
      { value: "mesec", label: "Ovog meseca" },
      { value: "bez", label: "Bez datuma" },
      { value: "period", label: "Od – do" },
    ],
  },
  vrsta: {
    empty: "Vrsta",
    options: [
      { value: "zadatak", label: "Zadaci" },
      { value: "odluka", label: "Odluke" },
    ],
  },
  prikaz: {
    empty: "Privatnost",
    options: [
      { value: "zajednicko", label: "Zajedničko" },
      { value: "privatno", label: "Privatno" },
    ],
  },
  ponavljanje: {
    empty: "Ponavljanje",
    options: [
      { value: "stalne", label: "Stalne" },
      { value: "jednokratne", label: "Jednokratne" },
    ],
  },
  beleska: {
    empty: "Beleška",
    options: [
      { value: "ima", label: "Ima belešku" },
      { value: "nema", label: "Nema belešku" },
    ],
  },
  redosled: {
    empty: "Redosled",
    options: [
      { value: "datum", label: "Najraniji datum" },
      { value: "datum-unazad", label: "Najkasniji datum" },
      { value: "dodato", label: "Poslednje dodato" },
      { value: "naziv", label: "Po nazivu" },
    ],
  },
};

export const NO_AREA = "bez";

export const EMPTY_FILTERS: SearchFilters = {
  status: "", datum: "", oblast: "", vrsta: "", prikaz: "", dodao: "", ponavljanje: "", beleska: "", redosled: "",
  od: "", do: "",
};

/** Nepoznate vrednosti iz adrese se zanemaruju. */
export function readFilters(params: Record<string, string | string[] | undefined>): SearchFilters {
  const filters = { ...EMPTY_FILTERS };
  for (const name of Object.keys(CHOICES) as ChoiceName[]) {
    filters[name] = CHOICES[name].options.find(({ value }) => value === params[name])?.value ?? "";
  }
  const { oblast, dodao, od } = params;
  if (oblast === NO_AREA || isId(oblast)) filters.oblast = oblast;
  if (isId(dodao)) filters.dodao = dodao;
  if (filters.datum === "period") {
    if (isDay(od)) filters.od = od;
    if (isDay(params.do)) filters.do = params.do;
  }
  return filters;
}

/** Koliko filtera sužava rezultate. Redosled ih ne sužava, a period bez datuma još ništa ne znači. */
export function countFilters(filters: SearchFilters): number {
  const { datum, od, do: until, status, oblast, vrsta, prikaz, dodao, ponavljanje, beleska } = filters;
  const hasDate = datum === "period" ? od || until : datum;
  return [hasDate, status, oblast, vrsta, prikaz, dodao, ponavljanje, beleska].filter(Boolean).length;
}

export function searchHref(query: string, filters: SearchFilters): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  for (const [name, value] of Object.entries(filters)) if (value) params.set(name, value);
  return params.size > 0 ? `/pretraga?${params}` : "/pretraga";
}

/** Prvi i poslednji dan izabranog perioda; null je bez granice. */
export function dateRange({ datum, od, do: until }: SearchFilters, today: Day): { from: Day | null; to: Day | null } {
  const monday = startOfWeek(today);
  const week = (offset: number) => ({ from: addDays(monday, offset), to: addDays(monday, offset + 6) });
  switch (datum) {
    case "proslo": return { from: null, to: addDays(today, -1) };
    case "danas": return { from: today, to: today };
    case "sutra": return { from: addDays(today, 1), to: addDays(today, 1) };
    case "prosla-nedelja": return week(-7);
    case "nedelja": return week(0);
    case "sledeca-nedelja": return week(7);
    case "mesec": return { from: `${today.slice(0, 7)}-01`, to: endOfMonth(today) };
    // Obrnuto upisan period se čita kao da je upisan pravim redom.
    case "period": return od && until && od > until ? { from: until, to: od } : { from: od || null, to: until || null };
    default: return { from: null, to: null };
  }
}

const STATUS: Record<string, ItemStatus> = { otvoreno: "open", zavrseno: "done", odustao: "dropped" };
const KIND: Record<string, ItemKind> = { zadatak: "task", odluka: "decision" };
const yesNo = (value: string, yes: string): boolean | null => (value ? value === yes : null);

/** Filteri u obliku koji čita upit; null znači da se ne filtrira. */
export function toConditions(filters: SearchFilters, today: Day) {
  return {
    status: STATUS[filters.status] ?? null,
    kind: KIND[filters.vrsta] ?? null,
    areaId: filters.oblast === NO_AREA ? null : filters.oblast || null,
    withoutArea: filters.oblast === NO_AREA,
    isPrivate: yesNo(filters.prikaz, "privatno"),
    ownerId: filters.dodao || null,
    isRepeating: yesNo(filters.ponavljanje, "stalne"),
    hasNote: yesNo(filters.beleska, "ima"),
    withoutDate: filters.datum === "bez",
    ...dateRange(filters, today),
  };
}
