"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { createInviteCode, hashInviteCode, INVITE_DAYS } from "@/lib/invite";
import { requireSession } from "@/lib/session";
import type { ActionResult } from "@/lib/types";
import { checkName, isId, MAX_ACCOUNT_NAME } from "@/lib/validation";

const DENIED = "Naloge može da menja samo vlasnik aplikacije.";
const MISSING = "Ovaj nalog više ne postoji.";
const UNIQUE_VIOLATION = "23505";

/** Pravi nalog i njegovu privatnu oblast „Lično“. Lozinku bira onaj ko dobije kod. */
export async function createAccount(input: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!user.isAdmin) return { error: DENIED };
  const name = checkName(input, MAX_ACCOUNT_NAME);
  if (name.error !== undefined) return { error: name.error };
  const code = createInviteCode();
  try {
    await db().query(
      `WITH added AS (
         INSERT INTO users (name, invite_hash, invite_expires_at)
         VALUES ($1, $2, now() + make_interval(days => $3)) RETURNING id
       )
       INSERT INTO areas (name, owner_id, sort_order)
       SELECT 'Lično', id, (SELECT coalesce(max(sort_order), 0) + 1 FROM areas) FROM added`,
      [name.value, hashInviteCode(code), INVITE_DAYS],
    );
  } catch (error) {
    if ((error as { code?: string }).code === UNIQUE_VIOLATION) return { error: "Nalog sa tim imenom već postoji." };
    throw error;
  }
  revalidatePath("/", "layout");
  return { code };
}

/** Novi kod za izbor lozinke. Stara lozinka važi dok se kod ne iskoristi. */
export async function renewInvite(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!user.isAdmin) return { error: DENIED };
  if (!isId(id) || id === user.id) return { error: MISSING };
  const code = createInviteCode();
  const { rowCount } = await db().query(
    "UPDATE users SET invite_hash = $2, invite_expires_at = now() + make_interval(days => $3) WHERE id = $1",
    [id, hashInviteCode(code), INVITE_DAYS],
  );
  if (rowCount !== 1) return { error: MISSING };
  revalidatePath("/", "layout");
  return { code };
}

/** Odjavljuje nalog sa svih uređaja i poništava lozinku. Podaci ostaju, a novi kod vraća pristup. */
export async function revokeAccess(id: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!user.isAdmin) return { error: DENIED };
  if (!isId(id) || id === user.id) return { error: MISSING };
  const { rowCount } = await db().query(
    `WITH signed_out AS (DELETE FROM sessions WHERE user_id = $1)
     UPDATE users SET password_hash = NULL, invite_hash = NULL, invite_expires_at = NULL WHERE id = $1`,
    [id],
  );
  if (rowCount !== 1) return { error: MISSING };
  revalidatePath("/", "layout");
  return {};
}
