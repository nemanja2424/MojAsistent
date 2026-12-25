/** Kolačić sa oznakama skupljenih sekcija na strani Plan, razdvojenim tačkom. */
export const FOLDED_COOKIE = "plan_skupljeno";

export const readFolded = (value: string | undefined): string[] => value?.split(".").filter(Boolean) ?? [];
