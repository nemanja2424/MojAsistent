// Preuzima srpski glas „Dragana“ u folder glas/. Pokreće se jednom: npm run glas
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const SOURCE = "https://huggingface.co/wozymandias/vidim-voice-sr-dragana/resolve/main";
const FOLDER = join(import.meta.dirname, "..", "glas");
const FILES = {
  "model.onnx": "35c44303cd8606d35da6b719d008c6f0ece4a296c13e28b548575a83f38052a0",
  "tokens.txt": "658f360e79e2e783230b06bab1df500f645540736b5b86832e82be860406a50e",
};

const hash = (data) => createHash("sha256").update(data).digest("hex");

await mkdir(FOLDER, { recursive: true });
for (const [name, expected] of Object.entries(FILES)) {
  const path = join(FOLDER, name);
  const existing = await readFile(path).catch(() => null);
  if (existing && hash(existing) === expected) {
    console.log(`${name}: već postoji`);
    continue;
  }
  console.log(`${name}: preuzimam…`);
  const response = await fetch(`${SOURCE}/${name}`);
  if (!response.ok) throw new Error(`Preuzimanje nije uspelo (${response.status}): ${name}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (hash(data) !== expected) throw new Error(`Fajl nije ispravan, pa nije sačuvan: ${name}`);
  await writeFile(path, data);
}
console.log("Glas je spreman.");
