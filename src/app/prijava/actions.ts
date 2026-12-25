"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { hashInviteCode } from "@/lib/invite";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, deleteSession } from "@/lib/session";
import { isId } from "@/lib/validation";

export type LoginState = { error: string } | undefined;

const MIN_LENGTH = 8;
const MAX_LENGTH = 200;
const MAX_ATTEMPTS = 5;
const WINDOW = "5 minutes";
const TOO_MANY = { error: "Previše pokušaja. Sačekaj 5 minuta." };

function read(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function checkNewPassword(formData: FormData): LoginState {
  const password = read(formData, "password");
  if (password.length < MIN_LENGTH) return { error: `Lozinka mora imati bar ${MIN_LENGTH} znakova.` };
  if (password.length > MAX_LENGTH) return { error: "Lozinka je predugačka." };
  if (password !== read(formData, "repeat")) return { error: "Lozinke se ne poklapaju." };
}

/**
 * Broji pokušaje po nalogu, pa jedan ne može da zaključa drugog.
 * Pokušaj se upisuje pre provere, pa ni istovremeni zahtevi ne mogu da zaobiđu ograničenje.
 */
async function isAllowed(userId: string): Promise<boolean> {
  await db().query("DELETE FROM login_attempts WHERE attempted_at < now() - $1::interval", [WINDOW]);
  const attempt = await db().query<{ id: string }>(
    "INSERT INTO login_attempts (user_id) SELECT id FROM users WHERE id = $1 RETURNING id",
    [userId],
  );
  if (attempt.rowCount !== 1) return true; // Nalog ne postoji, pa provera ionako ne prolazi.
  const recent = await db().query<{ count: number }>(
    "SELECT count(*)::int AS count FROM login_attempts WHERE user_id = $1",
    [userId],
  );
  if (recent.rows[0].count <= MAX_ATTEMPTS) return true;
  await db().query("DELETE FROM login_attempts WHERE id = $1", [attempt.rows[0].id]);
  return false;
}

async function enter(userId: string): Promise<never> {
  await db().query("DELETE FROM login_attempts WHERE user_id = $1", [userId]);
  await createSession(userId);
  redirect("/");
}

/** Prvi izbor lozinke za vlasnika. Radi samo dok je nema. */
export async function setPassword(_: LoginState, formData: FormData): Promise<LoginState> {
  const userId = read(formData, "user");
  const invalid = checkNewPassword(formData);
  if (invalid) return invalid;
  if (!isId(userId)) return { error: "Izaberi nalog." };
  const { rowCount } = await db().query(
    "UPDATE users SET password_hash = $2 WHERE id = $1 AND is_admin AND password_hash IS NULL",
    [userId, await hashPassword(read(formData, "password"))],
  );
  if (rowCount !== 1) return { error: "Lozinka je već izabrana. Osveži stranicu i prijavi se." };
  return enter(userId);
}

/** Izbor lozinke uz jednokratni kod. Odjavljuje nalog sa ostalih uređaja. */
export async function acceptInvite(_: LoginState, formData: FormData): Promise<LoginState> {
  const userId = read(formData, "user");
  const code = read(formData, "code");
  const invalid = checkNewPassword(formData);
  if (!code.trim()) return { error: "Upiši kod koji si dobio." };
  if (invalid) return invalid;
  if (!isId(userId)) return { error: "Izaberi nalog." };
  if (!(await isAllowed(userId))) return TOO_MANY;
  const { rowCount } = await db().query(
    `UPDATE users SET password_hash = $3, invite_hash = NULL, invite_expires_at = NULL
     WHERE id = $1 AND invite_hash = $2 AND invite_expires_at > now()`,
    [userId, hashInviteCode(code.slice(0, 40)), await hashPassword(read(formData, "password"))],
  );
  if (rowCount !== 1) return { error: "Kod nije tačan ili je istekao." };
  await db().query("DELETE FROM sessions WHERE user_id = $1", [userId]);
  return enter(userId);
}

export async function login(_: LoginState, formData: FormData): Promise<LoginState> {
  const userId = read(formData, "user");
  const password = read(formData, "password");
  if (!isId(userId)) return { error: "Izaberi nalog." };
  if (!password) return { error: "Upiši lozinku." };
  if (!(await isAllowed(userId))) return TOO_MANY;

  const { rows } = await db().query<{ password_hash: string | null }>("SELECT password_hash FROM users WHERE id = $1", [
    userId,
  ]);
  const stored = rows[0]?.password_hash;
  if (!stored || password.length > MAX_LENGTH || !(await verifyPassword(password, stored))) {
    return { error: "Pogrešna lozinka." };
  }
  return enter(userId);
}

export async function logout() {
  await deleteSession();
  redirect("/prijava");
}
