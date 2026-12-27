import "server-only";
import { sendNotification } from "web-push";
import { db } from "./db";
import { hasFirebase, sendToAndroid } from "./firebase";
import type { PushMessage, PushTarget } from "./notification";
import type { User } from "./session";

// Pregledači i sajt dodat na početni ekran idu preko Web Push-a, a Android aplikacija preko Firebase-a (`firebase.ts`).
// Kod Web Push-a je tekst šifrovan, pa ga servis pregledača ne vidi. Kod Firebase-a ga Google vidi.

/** Kontakt koji traže servisi za slanje. */
const CONTACT = "https://nemanja.website";
const TIMEOUT = 10_000;

function getKeys() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

/** Ključ koji pregledač traži pri uključivanju. null kad slanje u pregledače nije podešeno na ovom serveru. */
export const getPushKey = (): string | null => getKeys()?.publicKey ?? null;

/** Da li ovaj server može da šalje na taj uređaj. */
export const canSendTo = ({ p256dh }: PushTarget): boolean => (p256dh === null ? hasFirebase() : getKeys() !== null);

/** `gone`: uređaj više ne prima. `retry`: servis trenutno ne radi. */
export type PushResult = "sent" | "gone" | "retry" | "failed";

/** Vraća HTTP status servisa. Prekid veze je greška. */
async function sendToBrowser(endpoint: string, keys: { p256dh: string; auth: string }, message: PushMessage, seconds: number): Promise<number> {
  try {
    const { statusCode } = await sendNotification({ endpoint, keys }, JSON.stringify(message), {
      vapidDetails: { subject: CONTACT, ...getKeys()! }, TTL: seconds, urgency: "high", timeout: TIMEOUT,
    });
    return statusCode;
  } catch (error) {
    const { statusCode } = error as { statusCode?: number };
    if (statusCode) return statusCode;
    throw error;
  }
}

/** `seconds`: koliko servis čuva obaveštenje dok uređaj nije na mreži. */
export async function sendPush(target: PushTarget, message: PushMessage, seconds: number): Promise<PushResult> {
  if (!canSendTo(target)) return "failed";
  const { endpoint, p256dh, auth } = target;
  const wait = Math.max(0, Math.round(seconds));
  const service = p256dh === null ? "Firebase" : new URL(endpoint).hostname;
  try {
    const status = p256dh === null ? await sendToAndroid(endpoint, message, wait) : await sendToBrowser(endpoint, { p256dh, auth }, message, wait);
    if (status >= 200 && status < 300) return "sent";
    if (status === 404 || status === 410) {
      await db().query("DELETE FROM push_subscriptions WHERE endpoint = $1", [endpoint]);
      return "gone";
    }
    console.error(`Obaveštenje nije poslato (${service}):`, status);
    // 401 je istekla Firebase propusnica, a sledeći put se uzima nova.
    return status === 401 || status === 429 || status >= 500 ? "retry" : "failed";
  } catch (error) {
    console.error(`Obaveštenje nije poslato (${service}):`, (error as Error).message);
    return "retry";
  }
}

/** Prijava za obaveštenja na uređaju sa kog se gleda. */
export async function getPushTarget(user: User): Promise<PushTarget | null> {
  const { rows } = await db().query<PushTarget>("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE session_id = $1", [user.sessionId]);
  return rows[0] ?? null;
}

/** Ostali uređaji ovog naloga na koje obaveštenja stižu. */
export async function getOtherPushDevices(user: User): Promise<string[]> {
  const { rows } = await db().query<{ device: string | null }>(
    `SELECT s.device FROM push_subscriptions p JOIN sessions s ON s.id = p.session_id
     WHERE s.user_id = $1 AND s.id <> $2 AND s.expires_at > now() ORDER BY s.last_used_at DESC`,
    [user.id, user.sessionId],
  );
  return rows.map(({ device }) => device ?? "Nepoznat uređaj");
}
