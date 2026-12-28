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

/** Nalog u čije ime se nešto radi u pozadini, kad prijave iz pregledača nema. */
export async function findUser(id: string): Promise<User | null> {
  const { rows } = await db().query<User>(
    `SELECT u.id, u.name, u.is_admin AS "isAdmin", left(u.day_ends_at::text, 5) AS "dayEndsAt", u.report_seen_on AS "reportSeenOn", u.start_page AS "startPage",
            u.new_items_private AS "newItemsPrivate", a.id AS "defaultAreaId", '' AS "sessionId"
     FROM users u LEFT JOIN areas a ON a.id = u.default_area_id AND a.archived_at IS NULL AND (a.owner_id IS NULL OR a.owner_id = u.id)
     WHERE u.id = $1`,
    [id],
  );
  return rows[0] ?? null;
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
