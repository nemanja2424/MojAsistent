"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, deleteSession } from "@/lib/session";

export type LoginState = { error: string } | undefined;

const MIN_LENGTH = 8;
const MAX_LENGTH = 200;
const MAX_ATTEMPTS = 5;
const WINDOW = "5 minutes";

function readPassword(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Radi samo dok lozinka nije izabrana. */
export async function setPassword(_: LoginState, formData: FormData): Promise<LoginState> {
  const password = readPassword(formData, "password");
  if (password.length < MIN_LENGTH) return { error: `Lozinka mora imati bar ${MIN_LENGTH} znakova.` };
  if (password.length > MAX_LENGTH) return { error: "Lozinka je predugačka." };
  if (password !== readPassword(formData, "repeat")) return { error: "Lozinke se ne poklapaju." };

  const { rowCount } = await db().query("UPDATE settings SET password_hash = $1 WHERE password_hash IS NULL", [
    await hashPassword(password),
  ]);
  if (rowCount !== 1) return { error: "Lozinka je već izabrana. Osveži stranicu i prijavi se." };

  await createSession();
  redirect("/");
}

export async function login(_: LoginState, formData: FormData): Promise<LoginState> {
  const password = readPassword(formData, "password");
  if (!password) return { error: "Upiši lozinku." };

  // Pokušaj se upisuje pre provere, pa ni istovremeni zahtevi ne mogu da zaobiđu ograničenje.
  await db().query("DELETE FROM login_attempts WHERE attempted_at < now() - $1::interval", [WINDOW]);
  const attempt = await db().query<{ id: string }>("INSERT INTO login_attempts DEFAULT VALUES RETURNING id");
  const recent = await db().query<{ count: number }>("SELECT count(*)::int AS count FROM login_attempts");
  if (recent.rows[0].count > MAX_ATTEMPTS) {
    await db().query("DELETE FROM login_attempts WHERE id = $1", [attempt.rows[0].id]);
    return { error: "Previše pokušaja. Sačekaj 5 minuta." };
  }

  const { rows } = await db().query<{ password_hash: string | null }>("SELECT password_hash FROM settings");
  const stored = rows[0]?.password_hash;
  if (!stored || password.length > MAX_LENGTH || !(await verifyPassword(password, stored))) {
    return { error: "Pogrešna lozinka." };
  }

  await db().query("DELETE FROM login_attempts");
  await createSession();
  redirect("/");
}

export async function logout() {
  await deleteSession();
  redirect("/prijava");
}
