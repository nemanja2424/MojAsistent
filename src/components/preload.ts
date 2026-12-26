import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef } from "react";

/** Posle animacije prelaza, da osvežavanje ne preseče pokret. */
const REFRESH_DELAY = 400;

/**
 * Drži strane spremne u memoriji, pa prelaz na njih ne čeka server. Vraća funkciju koja to prekida.
 * Svaka izmena i svako osvežavanje brišu spremljeno, pa se odmah povlači ponovo.
 * `npm run dev` ništa ne učitava unapred: razlika se vidi tek posle `npm run build`.
 */
export function preload(router: ReturnType<typeof useRouter>, hrefs: string[]) {
  let isOver = false;
  const load = (href: string) => {
    if (!isOver) router.prefetch(href, { kind: "full", onInvalidate: () => load(href) });
  };
  hrefs.forEach(load);
  return () => {
    isOver = true;
  };
}

/** Spremljena strana se prikaže odmah, pa se dopuni onim što su u međuvremenu promenili drugi nalog ili Rajka. */
export function useRefreshOnArrival(pathname: string, isPreloaded: boolean) {
  const router = useRouter();
  const shown = useRef(pathname);
  useEffect(() => {
    if (shown.current === pathname) return;
    const timer = setTimeout(() => {
      shown.current = pathname;
      // Bez mreže bi osvežavanje ponovo učitalo celu aplikaciju i sklonilo ono što se već vidi.
      if (isPreloaded && navigator.onLine) startTransition(() => router.refresh());
    }, REFRESH_DELAY);
    return () => clearTimeout(timer);
  }, [router, pathname, isPreloaded]);
}
