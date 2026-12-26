/** Šta se otvara na adresi „/“, dakle pri ulasku u aplikaciju. */
export const START_PAGES = [
  { value: "danas", label: "Danas", href: "/danas" },
  { value: "plan", label: "Plan", href: "/plan" },
  { value: "rajka", label: "Rajka", href: "/agent" },
] as const;
export type StartPage = (typeof START_PAGES)[number]["value"];
