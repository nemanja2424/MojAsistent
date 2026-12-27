import type { SpeechPart } from "@/lib/speech";

export const SPEEDS = [0.85, 1, 1.2, 1.4];
const DEFAULT_SPEED = 1.2;
const SPEED_KEY = "brzina-citanja";

export const savedSpeed = () => {
  const saved = Number(localStorage.getItem(SPEED_KEY));
  return SPEEDS.includes(saved) ? saved : DEFAULT_SPEED;
};
export const saveSpeed = (speed: number) => localStorage.setItem(SPEED_KEY, String(speed));

// Ponovno slušanje istog teksta ne troši znakove dok je strana otvorena.
const heard = new Map<string, Blob>();
const MAX_HEARD = 100;

export async function fetchVoice({ text, isEnglish }: SpeechPart, signal: AbortSignal): Promise<Blob | null> {
  const known = heard.get(text);
  if (known) return known;
  const response = await fetch("/api/glas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, isEnglish }),
    signal,
  });
  if (response.status === 204) return null;
  if (response.status === 429) throw new Error(await response.text());
  if (!response.ok) throw new Error(response.status === 503 ? "Glas nije spreman na serveru." : "Čitanje nije uspelo.");
  const voice = await response.blob();
  if (heard.size >= MAX_HEARD) heard.delete(heard.keys().next().value!);
  heard.set(text, voice);
  return voice;
}

/** Poruka za korisnika. Prekid veze pregledač javlja kao TypeError. */
export const describeVoiceError = (error: unknown) =>
  error instanceof Error && !(error instanceof TypeError) ? error.message : "Nema veze sa serverom.";

/** Pušta jedan deo i čeka da se završi, preskoči ili prekine. Dok traje, `setSkip` drži funkciju za preskakanje. */
export function playVoice(player: HTMLAudioElement, voice: Blob, rate: number, signal: AbortSignal, setSkip: (skip: () => void) => void = () => {}) {
  return new Promise<void>((resolve, reject) => {
    const url = URL.createObjectURL(voice);
    const finish = (error?: Error) => {
      URL.revokeObjectURL(url);
      player.onended = null;
      player.onerror = null;
      signal.removeEventListener("abort", onAbort);
      setSkip(() => {});
      if (error) reject(error);
      else resolve();
    };
    const onAbort = () => finish();
    signal.addEventListener("abort", onAbort);
    player.onended = () => finish();
    player.onerror = () => finish(new Error("Zvuk ne može da se pusti."));
    setSkip(() => {
      player.pause();
      finish();
    });
    player.src = url;
    player.defaultPlaybackRate = rate;
    player.playbackRate = rate;
    player.play().catch((error: Error) => {
      // AbortError je samo znak da je u međuvremenu pritisnuta pauza ili stop.
      if (error.name !== "AbortError") finish(new Error("Telefon nije dozvolio zvuk. Pokušaj ponovo."));
    });
  });
}

/** Dužina jednog koraka u `measureVoice`, u sekundama. */
export const LEVEL_STEP = 0.04;

/** Jačina glasa kroz vreme, od 0 do 1, da usta mogu da ga prate. */
export async function measureVoice(voice: Blob): Promise<number[]> {
  const sound = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await voice.arrayBuffer());
  const samples = sound.getChannelData(0);
  const size = Math.round(sound.sampleRate * LEVEL_STEP);
  const levels: number[] = [];
  for (let start = 0; start < samples.length; start += size) {
    const step = samples.subarray(start, start + size);
    levels.push(Math.sqrt(step.reduce((sum, sample) => sum + sample * sample, 0) / step.length));
  }
  const loudest = Math.max(...levels, 0.001);
  return levels.map((level) => level / loudest);
}
