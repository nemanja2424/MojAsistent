"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";

/** Osvežava stranu na zadat broj milisekundi dok je na ekranu. null ne osvežava. */
export function useRefresh(every: number | null) {
  const router = useRouter();
  useEffect(() => {
    if (!every) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }, every);
    return () => clearInterval(timer);
  }, [router, every]);
}
