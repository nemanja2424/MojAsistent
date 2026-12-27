// Pravi ključeve za slanje obaveštenja i upisuje ih u .env.local. Pokreće se jednom na serveru: npm run push-kljucevi
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { generateVAPIDKeys } from "web-push";

const file = join(import.meta.dirname, "..", ".env.local");
if (!existsSync(file)) {
  console.error("Nema fajla .env.local, pa ključevi nisu napravljeni.");
  process.exit(1);
}
const text = readFileSync(file, "utf8");
if (/^\s*VAPID_/m.test(text)) {
  // Novi ključevi bi ugasili obaveštenja na svim uređajima.
  console.log("Ključevi već postoje u .env.local. Ništa nije promenjeno.");
} else {
  const { publicKey, privateKey } = generateVAPIDKeys();
  appendFileSync(file, `${text === "" || text.endsWith("\n") ? "" : "\n"}VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}\n`);
  console.log("Ključevi su upisani u .env.local. Sada ponovo pokreni aplikaciju.");
}
