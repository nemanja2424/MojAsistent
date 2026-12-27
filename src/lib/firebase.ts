import "server-only";
import { sign } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { PushMessage } from "./notification";

// Obaveštenja za Android aplikaciju, preko Firebase-a (FCM HTTP v1). Bez njihovog paketa, jer su potrebna samo dva zahteva.

/** Ključ servisnog naloga. Van projekta, u folderu naloga koji pokreće server, kao i `chatgpt.json`. */
const FILE = process.env.FIREBASE_FILE || join(homedir(), ".mojasistent", "firebase.json");
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const TIMEOUT = 10_000;
/** Isti naziv je u `nativePush.ts` i u AndroidManifest.xml. */
const CHANNEL = "podsetnici";

type Account = { project_id: string; client_email: string; private_key: string };

export const hasFirebase = (): boolean => existsSync(FILE);

let access: { token: string; until: number } | null = null;

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const post = (url: string, options: RequestInit) => fetch(url, { ...options, method: "POST", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });

/** Propusnica važi sat vremena, a nova se uzima minut ranije. */
async function getAccessToken({ client_email, private_key }: Account): Promise<string> {
  if (access && access.until > Date.now()) return access.token;
  const now = Math.floor(Date.now() / 1000);
  const claim = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iss: client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const assertion = `${claim}.${sign("RSA-SHA256", Buffer.from(claim), private_key).toString("base64url")}`;
  const response = await post(TOKEN_URL, { body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!response.ok) throw new Error(`prijava na Firebase: ${response.status}`);
  const { access_token, expires_in } = (await response.json()) as { access_token: string; expires_in: number };
  access = { token: access_token, until: Date.now() + (expires_in - 60) * 1000 };
  return access_token;
}

/** Vraća HTTP status. Prekid veze i neispravan ključ su greška. */
export async function sendToAndroid(token: string, { title, body, url, tag }: PushMessage, seconds: number): Promise<number> {
  const account = JSON.parse(await readFile(FILE, "utf8")) as Account;
  const response = await post(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    headers: { Authorization: `Bearer ${await getAccessToken(account)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title, ...(body && { body }) },
        data: { url },
        android: { priority: "HIGH", ttl: `${seconds}s`, notification: { channel_id: CHANNEL, tag } },
      },
    }),
  });
  if (response.status === 401) access = null;
  return response.status;
}
