import "server-only";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

// Model ionako gleda najviše 2 slike u sekundi, u maloj veličini. Više od toga samo troši kontekst.
const MAX_FRAMES = 120;
const MAX_FPS = 2;
const MAX_EDGE = 768;
const TIMEOUT = 120_000;

/** Video ne može da se pretvori. Poruka ide iza imena fajla. */
export class VideoError extends Error {}

/** Vrsta prema sadržaju. Izričito zadata ne dozvoljava ffmpeg-u liste koje vode na druge fajlove. */
function videoFormat(data: Buffer): "mov" | "matroska" | null {
  if (data.subarray(4, 8).toString("latin1") === "ftyp") return "mov";
  return data.readUInt32BE(0) === 0x1a45dfa3 ? "matroska" : null;
}

function run(args: string[]): Promise<{ code: number | null; log: string }> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error("ffmpeg ne postoji za ovaj sistem."));
    const child = spawn(ffmpegPath, ["-hide_banner", "-nostdin", ...args], { windowsHide: true, timeout: TIMEOUT });
    let log = "";
    child.stderr.on("data", (chunk) => (log = (log + chunk).slice(-20_000)));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, log }));
  });
}

/** H.264 MP4 bez zvuka, sa najviše 120 slika ravnomerno iz celog videa. */
export async function convertVideo(data: Buffer, maxSeconds: number): Promise<Buffer> {
  const format = data.length > 12 ? videoFormat(data) : null;
  if (!format) throw new VideoError("nije video koji može da se otvori.");
  const folder = await mkdtemp(join(tmpdir(), "rajka-"));
  try {
    const input = join(folder, "ulaz");
    const output = join(folder, "izlaz.mp4");
    await writeFile(input, data);
    const source = ["-protocol_whitelist", "file", "-f", format, "-i", input];

    // Bez izlaza ffmpeg samo ispiše podatke o videu i javi grešku.
    const { log } = await run(source);
    const time = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log);
    // Snimci iz pregledača nemaju upisano trajanje.
    const seconds = time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : MAX_FRAMES / MAX_FPS;
    if (seconds > maxSeconds) throw new VideoError(`je duži od ${maxSeconds / 60} minuta.`);

    const fps = Math.min(MAX_FPS, MAX_FRAMES / Math.max(seconds, 1));
    const scale = `scale='min(${MAX_EDGE},iw)':'min(${MAX_EDGE},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
    const result = await run([
      ...source, "-map", "0:v:0", "-an", "-sn", "-dn", "-vf", `fps=${fps.toFixed(4)},${scale}`, "-frames:v", String(MAX_FRAMES),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-y", output,
    ]);
    if (result.code !== 0) {
      console.error("Video:", result.log.slice(-1000));
      throw new VideoError("ne može da se pretvori. Probaj kraći video ili MP4.");
    }
    return await readFile(output);
  } finally {
    await rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}
