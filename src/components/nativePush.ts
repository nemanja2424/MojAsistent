import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";

// Obaveštenja u Android aplikaciji. Šalje ih server (`src/lib/firebase.ts`), a prikazuje telefon i kad je aplikacija zatvorena.

/** Isti naziv je u `src/lib/firebase.ts` i u AndroidManifest.xml. */
const CHANNEL = { id: "podsetnici", name: "Podsetnici", importance: 4 } as const;
const TOKEN_TIMEOUT = 20_000;

/** Starija instalirana aplikacija nema ovaj deo. */
export const hasNativePush = () => Capacitor.isPluginAvailable("PushNotifications");

export const isNativePushAllowed = async () => (await PushNotifications.checkPermissions()).receive === "granted";
export const askForNativePush = async () => (await PushNotifications.requestPermissions()).receive === "granted";

/** Adresa ovog telefona kod Firebase-a. */
export async function getNativePushToken(): Promise<string> {
  await PushNotifications.createChannel(CHANNEL);
  let resolve!: (token: string) => void;
  let reject!: (error: Error) => void;
  const token = new Promise<string>((onToken, onError) => {
    resolve = onToken;
    reject = onError;
  });
  const listeners = await Promise.all([
    PushNotifications.addListener("registration", ({ value }) => resolve(value)),
    PushNotifications.addListener("registrationError", ({ error }) => reject(new Error(error))),
  ]);
  const timer = setTimeout(() => reject(new Error("Firebase se ne javlja.")), TOKEN_TIMEOUT);
  try {
    await PushNotifications.register();
    return await token;
  } finally {
    clearTimeout(timer);
    listeners.forEach((listener) => void listener.remove());
  }
}

/** Dodir na obaveštenje, i kad je baš on otvorio aplikaciju. Vraća funkciju koja prekida slušanje. */
export function onNativePushTap(open: (url: unknown) => void): () => void {
  const listener = PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => open(notification.data?.url));
  return () => void listener.then((handle) => handle.remove());
}
