import "server-only";
import { sendNotification } from "web-push";
import { db } from "./db";
import type { PushMessage, PushTarget } from "./notification";
import type { User } from "./session";

// Web Push: obaveštenja za pregledače i sajt dodat na početni ekran. Tekst je šifrovan, pa ga servis pregledača ne vidi.

/** Kontakt koji traže servisi za slanje. */
const CONTACT = "https://nemanja.website";
const TIMEOUT = 10_000;

function getKeys() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

/** Ključ koji pregledač traži pri uključivanju. null kad slanje nije podešeno na ovom serveru. */
export const getPushKey = (): string | null => getKeys()?.publicKey ?? null;

/** `gone`: pregledač više ne prima. `retry`: servis trenutno ne radi. */
export type PushResult = "sent" | "gone" | "retry" | "failed";

/** `seconds`: koliko servis čuva obaveštenje dok uređaj nije na mreži. */
export async function sendPush({ endpoint, p256dh, auth }: PushTarget, message: PushMessage, seconds: number): Promise<PushResult> {
  const keys = getKeys();
  if (!keys) return "failed";
  try {
    await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
      vapidDetails: { subject: CONTACT, ...keys }, TTL: Math.max(0, Math.round(seconds)), urgency: "high", timeout: TIMEOUT,
    });
    return "sent";
  } catch (error) {
    const { statusCode, code, message: reason } = error as { statusCode?: number; code?: string; message?: string };
    if (statusCode === 404 || statusCode === 410) {
      await db().query("DELETE FROM push_subscriptions WHERE endpoint = $1", [endpoint]);
      return "gone";
    }
    console.error(`Obaveštenje nije poslato (${new URL(endpoint).hostname}):`, statusCode ?? code ?? reason);
    const isTemporary = statusCode ? statusCode === 429 || statusCode >= 500 : code !== undefined || reason === "Socket timeout";
    return isTemporary ? "retry" : "failed";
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
