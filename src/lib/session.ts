import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db";

const COOKIE = "mojasistent_session";
const SESSION_DAYS = 365;

// U bazi je samo heš, pa kopija baze nije dovoljna za prijavu.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession() {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db().query("DELETE FROM sessions WHERE expires_at <= now()");
  await db().query("INSERT INTO sessions (token_hash, expires_at) VALUES ($1, $2)", [hashToken(token), expires]);

  // Na lokalnoj mreži nema HTTPS-a, a `secure` kolačić tamo ne bi radio.
  const protocol = (await headers()).get("x-forwarded-proto")?.split(",")[0].trim();
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: protocol === "https",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function deleteSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE)?.value;
  if (token) await db().query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
  cookieStore.delete(COOKIE);
}

export const isLoggedIn = cache(async (): Promise<boolean> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return false;
  const { rowCount } = await db().query("SELECT 1 FROM sessions WHERE token_hash = $1 AND expires_at > now()", [
    hashToken(token),
  ]);
  return rowCount === 1;
});

/** Poziva se na vrhu svake zaštićene stranice i svake akcije. Layout nije dovoljan, jer se ne izvršava pri svakoj navigaciji. */
export async function requireSession() {
  if (!(await isLoggedIn())) redirect("/prijava");
}
