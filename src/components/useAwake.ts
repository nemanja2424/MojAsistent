import { useEffect } from "react";
import { isAndroidApp, Shell } from "./nativeApp";

/** Koliko delova strane ga trenutno traži: diktiranje i razgovor glasom mogu da se smenjuju. */
let wanted = 0;
const keepAppAwake = (change: 1 | -1) => {
  wanted += change;
  if (isAndroidApp()) Shell.keepAwake({ isOn: wanted > 0 }).catch(() => {});
};

/** Ekran ostaje upaljen, u aplikaciji i gde pregledač to ume. */
export function useAwake(isOn: boolean) {
  useEffect(() => {
    if (!isOn) return;
    let lock: WakeLockSentinel | null = null;
    let isOver = false;
    // Pregledač to ukine kad se strana skloni.
    const keep = async () => {
      if (document.visibilityState !== "visible") return;
      const next = await navigator.wakeLock?.request("screen").catch(() => null);
      if (isOver) void next?.release();
      else lock = next ?? null;
    };
    void keep();
    keepAppAwake(1);
    document.addEventListener("visibilitychange", keep);
    return () => {
      isOver = true;
      void lock?.release();
      keepAppAwake(-1);
      document.removeEventListener("visibilitychange", keep);
    };
  }, [isOn]);
}
