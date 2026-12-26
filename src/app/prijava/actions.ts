"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { hashInviteCode } from "@/lib/invite";
import { checkNewPassword, clearAttempts, isAllowed, MAX_PASSWORD, TOO_MANY } from "@/lib/login";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, deleteSession } from "@/lib/session";
import { isId } from "@/lib/validation";

export type LoginState = { error: string } | undefined;

function read(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

const checkNew = (formData: FormData) => checkNewPassword(read(formData, "password"), read(formData, "repeat"));

async function enter(userId: string): Promise<never> {
  await clearAttempts(userId);
  await createSession(userId);
  redirect("/");
}

/** Prvi izbor lozinke za vlasnika. Radi samo dok je nema. */
export async function setPassword(_: LoginState, formData: FormData): Promise<LoginState> {
  const userId = read(formData, "user");
  const invalid = checkNew(formData);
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
  const invalid = checkNew(formData);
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
  if (!stored || password.length > MAX_PASSWORD || !(await verifyPassword(password, stored))) {
    return { error: "Pogrešna lozinka." };
  }
  return enter(userId);
}

export async function logout() {
  await deleteSession();
  redirect("/prijava");
}
