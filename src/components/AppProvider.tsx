"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import {
  createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition,
} from "react";
import { currentDay, type Day, type Time } from "@/lib/day";
import type { ActionResult, Area } from "@/lib/types";
import { isAndroidApp, syncAppTheme } from "./nativeApp";
import { hasNativePush, onNativePushTap } from "./nativePush";
import styles from "./ui.module.css";

type AppData = {
  today: Day;
  dayEndsAt: Time;
  timezone: string;
  areas: Area[];
  user: { id: string; name: string };
  /** Sa čim počinje nova obaveza. */
  newItems: { isPrivate: boolean; areaId: string | null };
  /** Imena ostalih naloga, koji vide zajedničke stavke. */
  others: string[];
};
/** Otvoreno dodavanje. `day` je unapred izabran dan, npr. iz kalendara, a `text` unapred upisan, npr. iz Rajkinog odgovora. */
type Adding = { what: "one" | "week" | "habit" | "reminder"; day: Day | null; text: string };
type AppControls = {
  showToast: (toast: Toast) => void;
  adding: Adding | null;
  startAdding: (adding?: Partial<Adding>) => void;
  stopAdding: () => void;
};
type Toast = { message: string; undo?: () => Promise<ActionResult> };

const AppContext = createContext<(AppData & AppControls) | null>(null);

export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp radi samo unutar AppProvider.");
  return app;
}

/** Prekid veze postaje poruka, a ne pad cele stranice. Preusmeravanje na prijavu i dalje radi. */
async function attempt(action: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await action();
  } catch (error) {
    unstable_rethrow(error);
    return { error: "Nije sačuvano. Proveri vezu, pa pokušaj ponovo." };
  }
}

type RunOptions = {
  /** Izmena koja se vidi odmah, pre odgovora servera. */
  optimistic?: () => void;
  onSuccess?: (result: ActionResult) => void;
  /** Bez ovoga se greška prikazuje kao obaveštenje. */
  onError?: (message: string) => void;
};

export function useAction() {
  const { showToast } = useApp();
  const [pending, start] = useTransition();
  const run = (action: () => Promise<ActionResult>, options: RunOptions = {}) =>
    start(async () => {
      options.optimistic?.();
      const result = await attempt(action);
      const { error } = result;
      if (!error) options.onSuccess?.(result);
      else if (options.onError) options.onError(error);
      else showToast({ message: error });
    });
  return { pending, run };
}

/** Osvežava podatke kad se vratiš u aplikaciju i kad počne novi dan. */
function AutoRefresh({ today, dayEndsAt, timezone }: Pick<AppData, "today" | "dayEndsAt" | "timezone">) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => startTransition(() => router.refresh());
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = setInterval(() => {
      const isVisible = document.visibilityState === "visible";
      if (isVisible && currentDay(new Date(), timezone, dayEndsAt) !== today) refresh();
    }, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, today, dayEndsAt, timezone]);
  return null;
}

/** Dodir na obaveštenje: `public/sw.js`, a u Android aplikaciji telefon, javlja šta da se prikaže. */
function NotificationLinks() {
  const router = useRouter();
  useEffect(() => {
    const open = (url: unknown) => {
      if (typeof url === "string" && url.startsWith("/podsetnici")) router.push(url);
    };
    if (isAndroidApp()) return hasNativePush() ? onNativePushTap(open) : undefined;
    // Nema ga na adresi bez HTTPS-a, npr. kad telefon otvori razvojni server.
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined;
    const onMessage = ({ data }: MessageEvent) => open(data?.open);
    worker?.addEventListener("message", onMessage);
    return () => worker?.removeEventListener("message", onMessage);
  }, [router]);
  return null;
}

const TOAST_DURATION = 7000;

export function AppProvider({ children, ...data }: AppData & { children: React.ReactNode }) {
  const { today, dayEndsAt, timezone, areas, user, newItems, others } = data;
  const [toast, setToast] = useState<(Toast & { id: number }) | null>(null);
  const [undoing, startUndo] = useTransition();
  const lastId = useRef(0);
  const [adding, setAdding] = useState<Adding | null>(null);
  const startAdding = useCallback((next?: Partial<Adding>) => setAdding({ what: "one", day: null, text: "", ...next }), []);
  const stopAdding = useCallback(() => setAdding(null), []);

  const showToast = useCallback((next: Toast) => {
    lastId.current += 1;
    setToast({ ...next, id: lastId.current });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(syncAppTheme, []);

  const value = useMemo(
    () => ({ today, dayEndsAt, timezone, areas, user, newItems, others, showToast, adding, startAdding, stopAdding }),
    [today, dayEndsAt, timezone, areas, user, newItems, others, showToast, adding, startAdding, stopAdding],
  );

  const undo = toast?.undo;
  return (
    <AppContext value={value}>
      {children}
      <AutoRefresh today={today} dayEndsAt={dayEndsAt} timezone={timezone} />
      <NotificationLinks />
      <div className={styles.toastArea} role="status">
        {toast && (
          <div key={toast.id} className={styles.toast}>
            <span>{toast.message}</span>
            {undo && (
              <button
                type="button"
                disabled={undoing}
                onClick={() =>
                  startUndo(async () => {
                    const { error } = await attempt(undo);
                    showToast({ message: error ?? "Vraćeno." });
                  })
                }
              >
                Vrati
              </button>
            )}
          </div>
        )}
      </div>
    </AppContext>
  );
}
