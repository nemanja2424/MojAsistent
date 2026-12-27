import { addDays, endOfMonth, startOfWeek, type Day } from "./day.ts";
import type { ItemKind, ItemStatus } from "./types";
import { isDay, isId } from "./validation.ts";

// Pretraga i filteri žive u adresi. Prazna vrednost znači da filter nije uključen.

/** Delovi aplikacije u kojima se traži. */
export const WHERE = [
  { value: "", label: "Sve" },
  { value: "obaveze", label: "Obaveze" },
  { value: "podsetnici", label: "Podsetnici" },
  { value: "navike", label: "Navike" },
  { value: "rajka", label: "Rajka" },
  { value: "strane", label: "Strane" },
] as const;
export type Where = (typeof WHERE)[number]["value"];

/** Kraća reč bi našla skoro sve. */
export const MIN_QUERY = 2;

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

/** Filteri postoje samo za obaveze. */
export const readWhere = (value: string | string[] | undefined, filters: SearchFilters): Where =>
  Object.values(filters).some(Boolean) ? "obaveze" : (WHERE.find((option) => option.value === value)?.value ?? "");

/** Uključeni filteri sa nazivom za prikaz, npr. „Završeno“. Period se skida zajedno sa svojim datumima. */
export function activeFilters(filters: SearchFilters, names: { areas: { id: string; name: string }[]; people: { id: string; name: string }[] }) {
  const choices = (Object.keys(CHOICES) as ChoiceName[]).map((name) => ({
    name, label: CHOICES[name].options.find(({ value }) => value === filters[name])?.label,
  }));
  const area = filters.oblast === NO_AREA ? "Bez oblasti" : names.areas.find(({ id }) => id === filters.oblast)?.name;
  const person = names.people.find(({ id }) => id === filters.dodao)?.name;
  return [...choices, { name: "oblast" as const, label: area }, { name: "dodao" as const, label: person && `Dodao ${person}` }]
    .flatMap(({ name, label }) => (label ? [{ name, label }] : []));
}

/** Gotovi filteri na početnom ekranu pretrage. */
export const SHORTCUTS: { label: string; filters: Partial<SearchFilters> }[] = [
  { label: "Ostalo od ranije", filters: { status: "otvoreno", datum: "proslo" } },
  { label: "Ove nedelje", filters: { datum: "nedelja" } },
  { label: "Bez datuma", filters: { status: "otvoreno", datum: "bez" } },
  { label: "Odluke", filters: { vrsta: "odluka" } },
  { label: "Stalne obaveze", filters: { status: "otvoreno", ponavljanje: "stalne" } },
  { label: "Završeno", filters: { status: "zavrseno" } },
];

export function searchHref(query: string, filters: SearchFilters = EMPTY_FILTERS, where: Where = ""): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (where) params.set("gde", where);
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
