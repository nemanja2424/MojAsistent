import "server-only";
import { isPdf, isTextFile, MAX_FILE_BYTES, MAX_FILES, MAX_FILES_TEXT, MAX_IMAGE_BYTES } from "./chat-files";
import { formatCount } from "./format";

/** Prilog ne može da se primi. Poruka je za korisnika. */
export class FileError extends Error {}

export type Attachment = { name: string } & ({ kind: "image"; image: Buffer } | { kind: "text"; text: string });

const isJpeg = (data: Buffer) => data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;

async function readPdf(name: string, data: Buffer): Promise<string> {
  let text: string;
  try {
    const { extractText } = await import("unpdf");
    ({ text } = await extractText(new Uint8Array(data), { mergePages: true }));
  } catch (error) {
    console.error("PDF:", error);
    throw new FileError(`„${name}“ ne može da se otvori. Možda je zaključan lozinkom.`);
  }
  if (!text.trim()) throw new FileError(`„${name}“ nema tekst, verovatno je skeniran. Pošalji strane kao slike.`);
  return text;
}

/** Stari fajlovi sa Windowsa često nisu u UTF-8, pa bi umesto č i ć stajali znakovi pitanja. */
function readText(name: string, data: Buffer): string {
  if (data.includes(0)) throw new FileError(`„${name}“ nije tekstualni fajl.`);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1250").decode(data);
  }
}

export async function readAttachments(files: File[]): Promise<Attachment[]> {
  if (files.length > MAX_FILES) throw new FileError(`Uz jedno pitanje idu najviše ${MAX_FILES} fajla.`);
  const attachments: Attachment[] = [];
  let characters = 0;
  for (const file of files) {
    const name = file.name.replace(/[\u0000-\u001f<>"]/g, "").trim().slice(-100) || "fajl";
    if (file.size > MAX_FILE_BYTES) throw new FileError(`„${name}“ je veći od 10 MB.`);
    const data = Buffer.from(await file.arrayBuffer());
    if (isJpeg(data)) {
      if (data.length > MAX_IMAGE_BYTES) throw new FileError(`Slika „${name}“ je prevelika.`);
      attachments.push({ name, kind: "image", image: data });
      continue;
    }
    if (!isPdf(name) && !isTextFile(name)) throw new FileError(`„${name}“ nije podržan. Mogu slike, PDF i tekstualni fajlovi.`);
    // PostgreSQL ne prima znak nula u tekstu.
    const text = (isPdf(name) ? await readPdf(name, data) : readText(name, data)).replaceAll("\u0000", "").trim();
    if (!text) throw new FileError(`„${name}“ je prazan.`);
    characters += text.length;
    if (characters > MAX_FILES_TEXT) {
      throw new FileError(`Fajlovi imaju previše teksta. Uz jedno pitanje može najviše ${formatCount(MAX_FILES_TEXT)} znakova.`);
    }
    attachments.push({ name, kind: "text", text });
  }
  return attachments;
}
