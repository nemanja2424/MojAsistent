import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Day, Time } from "./day";
import { db } from "./db";
import { describeDevice } from "./device";
import type { StartPage } from "./start-page";

const COOKIE = "mojasistent_session";
const LAST_USER_COOKIE = "mojasistent_user";
const SESSION_DAYS = 365;

export type User = {
  id: string;
  name: string;
  isAdmin: boolean;
  dayEndsAt: Time;
  /** Dan u kome je poslednji put viđen jučerašnji izveštaj. */
  reportSeenOn: Day | null;
  startPage: StartPage;
  newItemsPrivate: boolean;
  /** Oblast za nove obaveze. Arhivirana ili tuđa se ovde ne pojavljuje. */
  defaultAreaId: string | null;
  sessionId: string;
};

// U bazi je samo heš, pa kopija baze nije dovoljna za prijavu.
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db().query("DELETE FROM sessions WHERE expires_at <= now()");
  const requestHeaders = await headers();
  await db().query("INSERT INTO sessions (token_hash, expires_at, user_id, device) VALUES ($1, $2, $3, $4)", [
    hashToken(token), expires, userId, describeDevice(requestHeaders.get("user-agent")),
  ]);

  // Na lokalnoj mreži nema HTTPS-a, a `secure` kolačić tamo ne bi radio.
  const protocol = requestHeaders.get("x-forwarded-proto")?.split(",")[0].trim();
  const options = { httpOnly: true, secure: protocol === "https", sameSite: "lax", path: "/", expires } as const;
  const cookieStore = await cookies();
  cookieStore.set(COOKIE, token, options);
  cookieStore.set(LAST_USER_COOKIE, userId, options);
}

export async function deleteSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE)?.value;
  if (token) await db().query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
  cookieStore.delete(COOKIE);
}

/** Nalog koji se poslednji prijavio na ovom uređaju. Služi samo da bude unapred izabran. */
export async function getLastUserId(): Promise<string | null> {
  return (await cookies()).get(LAST_USER_COOKIE)?.value ?? null;
}

export const getUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const { rows } = await db().query<User & { isStale: boolean }>(
    `SELECT u.id, u.name, u.is_admin AS "isAdmin", left(u.day_ends_at::text, 5) AS "dayEndsAt",
            u.report_seen_on AS "reportSeenOn", u.start_page AS "startPage", u.new_items_private AS "newItemsPrivate",
            a.id AS "defaultAreaId", s.id AS "sessionId",
            (s.device IS NULL OR s.last_used_at < now() - interval '10 minutes') AS "isStale"
     FROM sessions s JOIN users u ON u.id = s.user_id
     LEFT JOIN areas a ON a.id = u.default_area_id AND a.archived_at IS NULL AND (a.owner_id IS NULL OR a.owner_id = u.id)
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  );
  if (rows.length === 0) return null;
  const [{ isStale, ...user }] = rows;
  // Za spisak uređaja je dovoljno povremeno, pa se baza ne menja pri svakom zahtevu.
  if (isStale) {
    await db().query("UPDATE sessions SET last_used_at = now(), device = $2 WHERE id = $1", [user.sessionId, describeDevice((await headers()).get("user-agent"))]);
  }
  return user;
});

export type Session = { id: string; device: string | null; lastUsedAt: Date };

/** Gde je sve ovaj nalog prijavljen, prvo ovaj uređaj. */
export async function getSessions(user: User): Promise<Session[]> {
  const { rows } = await db().query<Session>(
    `SELECT id, device, last_used_at AS "lastUsedAt" FROM sessions
     WHERE user_id = $1 AND expires_at > now() ORDER BY id = $2 DESC, last_used_at DESC`,
    [user.id, user.sessionId],
  );
  return rows;
}

/**
 * Poziva se na vrhu svake zaštićene stranice i svake akcije. Layout nije dovoljan, jer se ne izvršava pri svakoj navigaciji.
 * Vraćeni nalog mora da se prosledi svakom upitu, jer on određuje šta sme da se vidi.
 */
export async function requireSession(): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/prijava");
  return user;
}
