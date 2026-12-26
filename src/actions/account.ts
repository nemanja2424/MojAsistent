"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { checkNewPassword, clearAttempts, isAllowed, MAX_PASSWORD, TOO_MANY } from "@/lib/login";
import { hashPassword, verifyPassword } from "@/lib/password";
import { requireSession } from "@/lib/session";
import { START_PAGES, type StartPage } from "@/lib/start-page";
import type { ActionResult } from "@/lib/types";
import { checkName, isId, MAX_ACCOUNT_NAME } from "@/lib/validation";

const UNIQUE_VIOLATION = "23505";

const done = (): ActionResult => {
  revalidatePath("/", "layout");
  return {};
};

export async function renameMyself(input: string): Promise<ActionResult> {
  const user = await requireSession();
  if (typeof input !== "string" || !input.trim()) return { error: "Upiši ime." };
  const name = checkName(input, MAX_ACCOUNT_NAME);
  if (name.error !== undefined) return { error: name.error };
  try {
    await db().query("UPDATE users SET name = $2 WHERE id = $1", [user.id, name.value]);
  } catch (error) {
    if ((error as { code?: string }).code === UNIQUE_VIOLATION) return { error: "Nalog sa tim imenom već postoji." };
    throw error;
  }
  return done();
}

/** Traži i sadašnju lozinku, da je ne promeni neko ko naiđe na otključan telefon. Ostali uređaji se odjavljuju. */
export async function changePassword(current: string, password: string, repeat: string): Promise<ActionResult> {
  const user = await requireSession();
  if ([current, password, repeat].some((value) => typeof value !== "string")) return { error: "Lozinka nije ispravna." };
  if (!current) return { error: "Upiši sadašnju lozinku." };
  const invalid = checkNewPassword(password, repeat);
  if (invalid) return invalid;
  if (!(await isAllowed(user.id))) return TOO_MANY;
  const { rows } = await db().query<{ password_hash: string | null }>("SELECT password_hash FROM users WHERE id = $1", [user.id]);
  const stored = rows[0]?.password_hash;
  if (!stored || current.length > MAX_PASSWORD || !(await verifyPassword(current, stored))) return { error: "Sadašnja lozinka nije tačna." };
  const { rowCount } = await db().query(
    `WITH changed AS (
       UPDATE users SET password_hash = $3, invite_hash = NULL, invite_expires_at = NULL WHERE id = $1 AND password_hash = $2 RETURNING id
     ), signed_out AS (
       DELETE FROM sessions WHERE user_id IN (SELECT id FROM changed) AND id <> $4
     )
     SELECT 1 FROM changed`,
    [user.id, stored, await hashPassword(password), user.sessionId],
  );
  if (rowCount !== 1) return { error: "Lozinka je u međuvremenu promenjena. Pokušaj ponovo." };
  await clearAttempts(user.id);
  return done();
}

/** Odjavljuje jedan uređaj ovog naloga, ili sve osim ovog kad `id` nije zadat. */
export async function signOutDevices(id: string | null): Promise<ActionResult> {
  const user = await requireSession();
  if (id !== null && !isId(id)) return { error: "Ovaj uređaj je već odjavljen." };
  await db().query("DELETE FROM sessions WHERE user_id = $1 AND id <> $2 AND ($3::bigint IS NULL OR id = $3::bigint)", [user.id, user.sessionId, id]);
  return done();
}

export async function setStartPage(page: StartPage): Promise<ActionResult> {
  const user = await requireSession();
  if (!START_PAGES.some(({ value }) => value === page)) return { error: "Ova strana ne može da bude početna." };
  await db().query("UPDATE users SET start_page = $2 WHERE id = $1", [user.id, page]);
  return done();
}

export async function setNewItemsPrivate(isPrivate: boolean): Promise<ActionResult> {
  const user = await requireSession();
  // Nejasan zahtev ne sme da učini nove obaveze zajedničkim.
  await db().query("UPDATE users SET new_items_private = $2 WHERE id = $1", [user.id, isPrivate !== false]);
  return done();
}

export async function setDefaultArea(areaId: string | null): Promise<ActionResult> {
  const user = await requireSession();
  if (areaId !== null && !isId(areaId)) return { error: "Oblast nije ispravna." };
  const { rowCount } = await db().query(
    `UPDATE users SET default_area_id = $2::bigint WHERE id = $1 AND ($2::bigint IS NULL OR EXISTS (
       SELECT 1 FROM areas WHERE id = $2::bigint AND archived_at IS NULL AND (owner_id IS NULL OR owner_id = $1)))`,
    [user.id, areaId],
  );
  return rowCount === 1 ? done() : { error: "Ova oblast više ne postoji." };
}
