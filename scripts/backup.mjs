// Pravi kopiju baze mojasistent u folderu backups/. Pokreće se sa: npm run backup
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

function findPgDump() {
  const root = "C:/Program Files/PostgreSQL";
  if (process.platform !== "win32" || !existsSync(root)) return "pg_dump";
  const versions = readdirSync(root).sort((a, b) => Number(b) - Number(a));
  return versions.map((version) => join(root, version, "bin", "pg_dump.exe")).find(existsSync) ?? "pg_dump";
}

function fail(message) {
  console.error(`Backup nije napravljen. ${message}`);
  process.exit(1);
}

if (!process.env.DATABASE_URL) fail("Nedostaje DATABASE_URL u .env.local.");
const url = new URL(process.env.DATABASE_URL);
const database = decodeURIComponent(url.pathname.slice(1));
if (database !== "mojasistent") fail(`Očekivana je baza mojasistent, a ne ${database}.`);

const now = new Date();
const stamp = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace("T", "_").replaceAll(":", "-");
const folder = join(import.meta.dirname, "..", "backups");
const file = join(folder, `mojasistent_${stamp}.dump`);
const unfinished = `${file}.tmp`;
mkdirSync(folder, { recursive: true });

const result = spawnSync(
  findPgDump(),
  ["-Fc", "--no-password", "--exclude-table-data=sessions", "--exclude-table-data=push_subscriptions", "--exclude-table-data=login_attempts", "-f", unfinished],
  {
    stdio: "inherit",
    // Lozinka ide kroz okruženje, pa se ne vidi među pokrenutim programima.
    env: {
      ...process.env,
      PGHOST: url.hostname,
      PGPORT: url.port || "5432",
      PGUSER: decodeURIComponent(url.username),
      PGPASSWORD: decodeURIComponent(url.password),
      PGDATABASE: database,
    },
  },
);
if (result.error || result.status !== 0) {
  rmSync(unfinished, { force: true });
  fail(result.error ? result.error.message : "Poruka programa pg_dump je iznad.");
}
renameSync(unfinished, file);
console.log(`Backup je sačuvan: ${file}`);
