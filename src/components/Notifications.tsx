"use client";

import { BellRing, Send } from "lucide-react";
import { useEffect, useOptimistic, useState, useSyncExternalStore } from "react";
import { testPush, turnOffPush, turnOnPush } from "@/actions/push";
import type { ActionResult } from "@/lib/types";
import { useAction, useApp } from "./AppProvider";
import { isAndroidApp } from "./nativeApp";
import { askForNativePush, getNativePushToken, hasNativePush, isNativePushAllowed } from "./nativePush";
import { SettingsSwitch } from "./SettingsRow";
import settings from "./settings.module.css";

type Support = "browser" | "app" | "old-app" | "iphone" | "none";

/** Šta ovaj uređaj može. Na iPhone-u i iPad-u obaveštenja rade samo kad je sajt otvoren sa početnog ekrana. */
function findSupport(): Support {
  if (isAndroidApp()) return hasNativePush() ? "app" : "old-app";
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return "browser";
  const isApple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return isApple && !window.matchMedia("(display-mode: standalone)").matches ? "iphone" : "none";
}
const subscribeToNothing = () => () => {};

/** Prijava koju pregledač zaista ima, ili null. */
async function readEndpoint(): Promise<string | null> {
  if (Notification.permission !== "granted") return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription())?.endpoint ?? null;
}

const toBytes = (key: string) => Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));

async function turnOnApp(): Promise<ActionResult> {
  if (!(await askForNativePush())) {
    return { error: "Obaveštenja nisu dozvoljena. Uključi ih u podešavanjima telefona: Aplikacije > MojAsistent > Obaveštenja, pa pokušaj ponovo." };
  }
  let token: string;
  try {
    token = await getNativePushToken();
  } catch {
    return { error: "Telefon nije uspeo da uključi obaveštenja. Proveri vezu, pa pokušaj ponovo." };
  }
  return turnOnPush({ token });
}

async function turnOnBrowser(publicKey: string): Promise<ActionResult> {
  // Mora prvo, dok pregledač još računa da je ovo odgovor na dodir.
  const permission = await Notification.requestPermission();
  if (permission === "denied") return { error: "Obaveštenja su blokirana za ovaj sajt. Dozvoli ih u podešavanjima pregledača ili telefona, pa uključi ponovo." };
  if (permission !== "granted") return { error: "Nije uključeno, jer dozvola nije data." };
  let subscription: PushSubscription;
  try {
    await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
    const { pushManager } = await navigator.serviceWorker.ready;
    // Stara prijava može da bude vezana za druge ključeve.
    await (await pushManager.getSubscription())?.unsubscribe();
    subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });
  } catch {
    return { error: "Pregledač nije uspeo da uključi obaveštenja. Proveri vezu, pa pokušaj ponovo." };
  }
  return turnOnPush(subscription.toJSON());
}

async function turnOffBrowser(): Promise<ActionResult> {
  const result = await turnOffPush();
  const registration = await navigator.serviceWorker.getRegistration("/");
  await (await registration?.pushManager.getSubscription())?.unsubscribe();
  return result;
}

/** Prekidač za ovaj uređaj. `saved` je njegova prijava na serveru. */
export function Notifications({ publicKey, hasFirebase, saved }: { publicKey: string | null; hasFirebase: boolean; saved: string | null }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const support = useSyncExternalStore<Support | null>(subscribeToNothing, findSupport, () => null);
  const [endpoint, setEndpoint] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState("");
  // Dok uređaj ne odgovori, važi ono što piše na serveru.
  const [isOn, setIsOn] = useOptimistic(saved !== null && (endpoint === undefined || endpoint === saved));

  useEffect(() => {
    if (support !== "browser" && support !== "app") return;
    let isOver = false;
    // Token u aplikaciji je uvek isti, pa se gleda samo da li je dozvola i dalje data.
    const read = support === "browser" ? readEndpoint() : isNativePushAllowed().then((isAllowed) => (isAllowed ? saved : null));
    read
      .catch(() => null)
      .then((found) => {
        if (!isOver) setEndpoint(found);
      });
    return () => {
      isOver = true;
    };
  }, [support, saved]);

  const isApp = support === "app";
  if (support === "old-app") return <p className={settings.note}>Za obaveštenja instaliraj novu verziju aplikacije.</p>;
  if (isApp ? !hasFirebase : !publicKey) return <p className={settings.note}>Slanje obaveštenja još nije podešeno na serveru.</p>;
  if (support === "none") {
    return <p className={settings.note}>Ovaj pregledač ne podržava obaveštenja. Na iPhone-u je potreban iOS 16.4 ili noviji, a na računaru Chrome, Edge, Firefox ili Safari.</p>;
  }
  if (support === "iphone") {
    return (
      <section className={settings.panel} aria-labelledby="iphone-title">
        <h2 id="iphone-title">Prvo dodaj na početni ekran</h2>
        <p>Na iPhone-u obaveštenja rade samo tako.</p>
        <ol>
          <li>Dodirni „Podeli“ (kvadrat sa strelicom nagore). Ako ga ne vidiš, prvo dodirni tri tačke.</li>
          <li>Izaberi „Add to Home Screen“ (dodaj na početni ekran) i potvrdi.</li>
          <li>Otvori MojAsistent sa nove ikonice i prijavi se.</li>
          <li>Vrati se na Podešavanja, pa Obaveštenja, i uključi ih.</li>
        </ol>
      </section>
    );
  }

  const change = (next: boolean) => {
    if (pending) return;
    setError("");
    run(() => (isApp ? (next ? turnOnApp() : turnOffPush()) : next ? turnOnBrowser(publicKey!) : turnOffBrowser()), {
      optimistic: () => setIsOn(next),
      onError: setError,
      onSuccess: () => {
        // Prijava je tek napravljena, a tačnu adresu javlja sledeće čitanje.
        setEndpoint(undefined);
        showToast({ message: next ? "Obaveštenja su uključena na ovom uređaju." : "Obaveštenja su isključena na ovom uređaju." });
      },
    });
  };

  return (
    <>
      <div className={settings.group}>
        <SettingsSwitch
          id="ovaj-uredjaj"
          Icon={BellRing}
          title="Na ovom uređaju"
          value={isOn ? `Podsetnici stižu i kad je ${isApp ? "aplikacija zatvorena" : "sajt zatvoren"}` : "Isključena su"}
          isOn={isOn}
          onChange={change}
        />
      </div>
      <p role="alert" className={settings.warning} hidden={!error}>
        {error}
      </p>
      {isOn && (
        <button
          type="button"
          className={`button secondary ${settings.wide} ${settings.add}`}
          disabled={pending}
          onClick={() => run(testPush, { onSuccess: () => showToast({ message: "Poslato. Trebalo bi da stigne za nekoliko sekundi." }) })}
        >
          <Send size={20} aria-hidden="true" />
          Pošalji probno obaveštenje
        </button>
      )}
    </>
  );
}
