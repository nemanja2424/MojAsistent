import { isPdf, isTextFile, isVideo, MAX_FILE_BYTES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, UNSUPPORTED } from "@/lib/chat-files";
import type { ChatFile } from "@/lib/types";

/** Fajl izabran za slanje. Slika je već umanjena. */
export type Draft = { key: string; name: string; kind: ChatFile["kind"]; blob: Blob; url: string | null };
/** Fajl uz poslato pitanje, za prikaz. */
export type ShownFile = Pick<Draft, "key" | "name" | "kind" | "url">;

export const toShown = ({ id, name, kind }: ChatFile): ShownFile => ({
  key: id, name, kind, url: kind === "image" ? `/api/rajka/slika/${id}` : null,
});

/** Dovoljno da se pročita tekst sa slike, a da zahtev ostane mali. */
const MAX_EDGE = 1600;

async function shrinkImage(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; // JPEG nema providnost
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("Slika nije pretvorena.");
  return blob;
}

let lastKey = 0;

/** Vraća spreman fajl, ili poruku zašto ne može da se doda. */
export async function prepareFile(file: File): Promise<Draft | string> {
  const key = `novi-${++lastKey}`;
  const { name } = file;
  if (file.type.startsWith("image/")) {
    try {
      const blob = await shrinkImage(file);
      if (blob.size > MAX_IMAGE_BYTES) return `Slika „${name}“ je prevelika.`;
      return { key, name, kind: "image", blob, url: URL.createObjectURL(blob) };
    } catch {
      return `Slika „${name}“ ne može da se otvori. Probaj JPG ili PNG.`;
    }
  }
  const kind = isVideo(name) ? "video" : isPdf(name) ? "pdf" : isTextFile(name) ? "text" : null;
  if (!kind) return `„${name}“ ${UNSUPPORTED}`;
  const limit = kind === "video" ? MAX_VIDEO_BYTES : MAX_FILE_BYTES;
  if (file.size > limit) return `„${name}“ je veći od ${limit / 1024 / 1024} MB.`;
  return { key, name, kind, blob: file, url: null };
}
