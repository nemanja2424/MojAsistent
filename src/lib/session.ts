import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Day, Time } from "./day";
import { db } from "./db";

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
};

// U bazi je samo heš, pa kopija baze nije dovoljna za prijavu.
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db().query("DELETE FROM sessions WHERE expires_at <= now()");
  await db().query("INSERT INTO sessions (token_hash, expires_at, user_id) VALUES ($1, $2, $3)", [
    hashToken(token), expires, userId,
  ]);

  // Na lokalnoj mreži nema HTTPS-a, a `secure` kolačić tamo ne bi radio.
  const protocol = (await headers()).get("x-forwarded-proto")?.split(",")[0].trim();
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
  const { rows } = await db().query<User>(
    `SELECT u.id, u.name, u.is_admin AS "isAdmin", left(u.day_ends_at::text, 5) AS "dayEndsAt",
            u.report_seen_on AS "reportSeenOn"
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
});

/**
 * Poziva se na vrhu svake zaštićene stranice i svake akcije. Layout nije dovoljan, jer se ne izvršava pri svakoj navigaciji.
 * Vraćeni nalog mora da se prosledi svakom upitu, jer on određuje šta sme da se vidi.
 */
export async function requireSession(): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/prijava");
  return user;
}
