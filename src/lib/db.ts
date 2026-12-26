import "server-only";
import { Pool, types, type PoolClient } from "pg";

// DATE ostaje tekst "YYYY-MM-DD". Pretvaranje u Date bi moglo da pomeri dan zbog vremenske zone.
types.setTypeParser(types.builtins.DATE, (value) => value);

const globalForDb = globalThis as unknown as { pool?: Pool };

function createPool() {
  if (!process.env.DATABASE_URL) {
    throw new Error("Nedostaje DATABASE_URL u .env.local.");
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 5000 });
  pool.on("error", (error) => console.error("Prekinuta veza sa bazom:", error.message));
  return pool;
}

// Jedan pool i kad razvojni server ponovo učita modul.
export function db() {
  return (globalForDb.pool ??= createPool());
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
