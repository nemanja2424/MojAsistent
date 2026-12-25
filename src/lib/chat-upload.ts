import "server-only";
import {
  isPdf, isTextFile, isVideo, MAX_FILE_BYTES, MAX_FILES, MAX_FILES_TEXT, MAX_IMAGE_BYTES, MAX_PAGE_IMAGES, MAX_VIDEO_BYTES,
  MAX_VIDEO_SECONDS, UNSUPPORTED,
} from "./chat-files";
import { formatCount } from "./format";
import { convertVideo, VideoError } from "./video";

/** Prilog ne može da se primi. Poruka je za korisnika. */
export class FileError extends Error {}

export type Page = { number: number; image: Buffer | null; text: string };
export type Attachment = { name: string } & (
  | { kind: "image"; image: Buffer }
  | { kind: "video"; video: Buffer }
  | { kind: "pdf"; pages: Page[] }
  | { kind: "text"; text: string }
);

const isJpeg = (data: Buffer) => data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
/** PostgreSQL ne prima znak nula u tekstu. */
const cleanText = (text: string) => text.replaceAll("\u0000", "").trim();

/** Oko 150 tačaka po inču za A4: sitan tekst se čita, a strana troši oko 2.000 tokena. */
const PAGE_EDGE = 1754;
const MAX_PAGES = 300;

async function readPdf(name: string, data: Buffer): Promise<Page[]> {
  const { extractText, getDocumentProxy, renderPageAsImage } = await import("unpdf");
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(new Uint8Array(data), { maxImageSize: 40_000_000 });
  } catch (error) {
    console.error("PDF:", error);
    throw new FileError(`„${name}“ ne može da se otvori. Možda je zaključan lozinkom.`);
  }
  try {
    if (pdf.numPages > MAX_PAGES) throw new FileError(`„${name}“ ima više od ${MAX_PAGES} strana.`);
    const { text } = await extractText(pdf, { mergePages: false });
    const pages: Page[] = text.map((page, index) => ({ number: index + 1, image: null, text: cleanText(page) }));
    for (const page of pages.slice(0, MAX_PAGE_IMAGES)) {
      const { width, height } = (await pdf.getPage(page.number)).getViewport({ scale: 1 });
      const image = await renderPageAsImage(pdf, page.number, {
        canvasImport: () => import("@napi-rs/canvas"),
        scale: PAGE_EDGE / Math.max(width, height),
        format: "jpeg",
        quality: 0.8,
      });
      page.image = Buffer.from(image);
    }
    return pages;
  } catch (error) {
    if (error instanceof FileError) throw error;
    console.error("PDF:", error);
    throw new FileError(`Strane iz „${name}“ ne mogu da se prikažu.`);
  } finally {
    await pdf.cleanup().catch(() => {});
  }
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

async function readVideo(name: string, data: Buffer): Promise<Buffer> {
  try {
    return await convertVideo(data, MAX_VIDEO_SECONDS);
  } catch (error) {
    if (error instanceof VideoError) throw new FileError(`„${name}“ ${error.message}`);
    throw error;
  }
}

async function readAttachment(file: File, name: string): Promise<Attachment> {
  const data = Buffer.from(await file.arrayBuffer());
  if (isJpeg(data)) {
    if (data.length > MAX_IMAGE_BYTES) throw new FileError(`Slika „${name}“ je prevelika.`);
    return { name, kind: "image", image: data };
  }
  if (isVideo(name)) return { name, kind: "video", video: await readVideo(name, data) };
  if (isPdf(name)) return { name, kind: "pdf", pages: await readPdf(name, data) };
  if (!isTextFile(name)) throw new FileError(`„${name}“ ${UNSUPPORTED}`);
  const text = cleanText(readText(name, data));
  if (!text) throw new FileError(`„${name}“ je prazan.`);
  return { name, kind: "text", text };
}

/** Ono što se modelu šalje kao tekst. */
function textSize(file: Attachment): number {
  if (file.kind === "text") return file.text.length;
  if (file.kind === "pdf") return file.pages.reduce((sum, page) => sum + (page.image ? 0 : page.text.length), 0);
  return 0;
}

export async function readAttachments(files: File[]): Promise<Attachment[]> {
  if (files.length > MAX_FILES) throw new FileError(`Uz jedno pitanje idu najviše ${MAX_FILES} fajla.`);
  if (files.filter(({ name }) => isVideo(name)).length > 1) throw new FileError("Uz jedno pitanje ide samo jedan video.");
  const attachments: Attachment[] = [];
  for (const file of files) {
    const name = file.name.replace(/[\u0000-\u001f<>"]/g, "").trim().slice(-100) || "fajl";
    const limit = isVideo(name) ? MAX_VIDEO_BYTES : MAX_FILE_BYTES;
    if (file.size > limit) throw new FileError(`„${name}“ je veći od ${limit / 1024 / 1024} MB.`);
    attachments.push(await readAttachment(file, name));
    if (attachments.reduce((sum, item) => sum + textSize(item), 0) > MAX_FILES_TEXT) {
      throw new FileError(
        `Fajlovi imaju previše teksta. Uz jedno pitanje može najviše ${formatCount(MAX_FILES_TEXT)} znakova; pošalji samo potrebne strane.`,
      );
    }
  }
  return attachments;
}
