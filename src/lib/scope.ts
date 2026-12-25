import type { Item } from "./types";

/** Filter „Sve / Zajedničko / Privatno“ iz adrese stranice. */
export type Scope = "sve" | "zajednicko" | "privatno";

export const readScope = (value: string | string[] | undefined): Scope =>
  value === "zajednicko" || value === "privatno" ? value : "sve";

/** null: i privatno i zajedničko */
export const scopeToPrivate = (scope: Scope): boolean | null => (scope === "sve" ? null : scope === "privatno");

export const inScope = (scope: Scope) => (item: Item) => scope === "sve" || item.isPrivate === (scope === "privatno");

/** Adresa sa filterima; podrazumevani se izostavljaju. */
export function filterHref(path: string, scope: Scope, areaId: string | null = null): string {
  const query = new URLSearchParams();
  if (scope !== "sve") query.set("prikaz", scope);
  if (areaId) query.set("oblast", areaId);
  return query.size > 0 ? `${path}?${query}` : path;
}
