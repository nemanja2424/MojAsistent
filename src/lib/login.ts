import "server-only";
import { db } from "./db";

// Zajedničko za prijavu i promenu lozinke.

const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 200;
const MAX_ATTEMPTS = 5;
const WINDOW = "5 minutes";
export const TOO_MANY = { error: "Previše pokušaja. Sačekaj 5 minuta." };

/** Šta nije u redu sa novom lozinkom, ili undefined. */
export function checkNewPassword(password: string, repeat: string): { error: string } | undefined {
  if (password.length < MIN_PASSWORD) return { error: `Lozinka mora imati bar ${MIN_PASSWORD} znakova.` };
  if (password.length > MAX_PASSWORD) return { error: "Lozinka je predugačka." };
  if (password !== repeat) return { error: "Lozinke se ne poklapaju." };
}

/**
 * Broji pokušaje po nalogu, pa jedan ne može da zaključa drugog.
 * Pokušaj se upisuje pre provere, pa ni istovremeni zahtevi ne mogu da zaobiđu ograničenje.
 */
export async function isAllowed(userId: string): Promise<boolean> {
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

export async function clearAttempts(userId: string) {
  await db().query("DELETE FROM login_attempts WHERE user_id = $1", [userId]);
}
