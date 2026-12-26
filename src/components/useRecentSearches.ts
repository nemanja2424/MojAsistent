import { useCallback, useMemo, useSyncExternalStore } from "react";

const MAX_RECENT = 6;
const CHANGED = "skorasnje-pretrage";

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]"; // Pregledač ne dozvoljava čuvanje.
  }
}

function write(key: string, list: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGED));
}

function parse(saved: string): string[] {
  try {
    const list: unknown = JSON.parse(saved);
    return Array.isArray(list) ? list.filter((one) => typeof one === "string") : [];
  } catch {
    return [];
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Poslednje pretrage. Čuvaju se samo na ovom uređaju, za svaki nalog posebno. */
export function useRecentSearches(userId: string) {
  const key = `pretrage-${userId}`;
  const saved = useSyncExternalStore(subscribe, () => read(key), () => "[]");
  const recent = useMemo(() => parse(saved), [saved]);
  const remember = useCallback(
    (query: string) => {
      const others = parse(read(key)).filter((one) => one.toLowerCase() !== query.toLowerCase());
      write(key, [query, ...others].slice(0, MAX_RECENT));
    },
    [key],
  );
  const forget = useCallback(() => write(key, []), [key]);
  return { recent, remember, forget };
}
