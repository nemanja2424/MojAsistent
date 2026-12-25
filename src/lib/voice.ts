import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { toSpoken } from "./speech";

// Glas „Dragana“ radi na našem serveru, pa tekst ne ide nikome. Fajlove preuzima `npm run glas`.
// Model se pokreće direktno: sherpa-onnx izbacuje š, č, ć i ž, i dodaje nerazumljiv slog na kraj rečenice.

const SAMPLE_RATE = 22050;
/** Ujednačenost izgovora i brzina: izabrano merenjem razumljivosti. */
const SCALES = [0.5, 1.05, 0.5];
const BLANK = 0;
const START = 1;
const END = 2;

type Voice = { session: InferenceSession; tokens: Map<string, number> };

async function load(): Promise<Voice> {
  const folder = join(process.cwd(), "glas");
  const [session, list] = await Promise.all([
    InferenceSession.create(join(folder, "model.onnx"), { intraOpNumThreads: 2 }),
    readFile(join(folder, "tokens.txt"), "utf8"),
  ]);
  const tokens = new Map<string, number>();
  for (const line of list.split("\n")) {
    const match = line.match(/^(.*?)\s*(\d+)\r?$/);
    if (match) tokens.set(match[1] || " ", Number(match[2]));
  }
  return { session, tokens };
}

let voice: Promise<Voice> | null = null;

function getVoice(): Promise<Voice> {
  voice ??= load().catch((error) => {
    voice = null; // posle preuzimanja glasa radi bez ponovnog pokretanja
    throw error;
  });
  return voice;
}

/** Pretvara tekst u zvuk (WAV). Vraća null ako u tekstu nema šta da se pročita. */
export async function speak(text: string): Promise<Buffer<ArrayBuffer> | null> {
  const spoken = toSpoken(text);
  if (!/\p{L}/u.test(spoken)) return null;
  const { session, tokens } = await getVoice();
  const ids = [START, BLANK];
  for (const letter of spoken.normalize("NFD")) {
    const id = tokens.get(letter);
    if (id !== undefined) ids.push(id, BLANK);
  }
  ids.push(END);
  const result = await session.run({
    input: new Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new Tensor("int64", BigInt64Array.of(BigInt(ids.length)), [1]),
    scales: new Tensor("float32", Float32Array.from(SCALES), [3]),
  });
  return toWav(result[session.outputNames[0]].data as Float32Array);
}

function toWav(samples: Float32Array): Buffer<ArrayBuffer> {
  const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0.01);
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  // Ista jačina za svaku rečenicu.
  samples.forEach((sample, index) => wav.writeInt16LE(Math.round((sample / peak) * 0.9 * 32767), 44 + index * 2));
  return wav;
}
