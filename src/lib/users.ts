import "server-only";
import { db } from "./db";
import type { User } from "./session";
import type { Account } from "./types";

export async function getAccounts(): Promise<Account[]> {
  const { rows } = await db().query<Account>(
    `SELECT id, name, is_admin AS "isAdmin", password_hash IS NOT NULL AS "hasPassword",
            coalesce(invite_expires_at > now(), false) AS "hasInvite"
     FROM users ORDER BY id`,
  );
  return rows;
}

/** Imena ostalih, za tekst „vidi i Marko“. */
export async function getOthers(user: User): Promise<string[]> {
  const { rows } = await db().query<{ name: string }>("SELECT name FROM users WHERE id <> $1 ORDER BY id", [user.id]);
  return rows.map((row) => row.name);
}

/** Svi nalozi, za filter „Ko je dodao“. */
export async function getPeople(): Promise<{ id: string; name: string }[]> {
  const { rows } = await db().query<{ id: string; name: string }>("SELECT id, name FROM users ORDER BY id");
  return rows;
}
