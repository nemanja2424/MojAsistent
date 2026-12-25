import { speakGoogle, VoiceLimitError } from "@/lib/google-voice";
import { getUser } from "@/lib/session";
import { MAX_TITLE } from "@/lib/validation";

/** Naslov, uz vreme i vrstu koji se čitaju ispred njega. */
const MAX_TEXT = MAX_TITLE + 100;

/** Čita jedan deo: stavku sa ekrana Danas ili nekoliko rečenica iz Rajkinog odgovora. POST, da tekst ne ostane u adresi i dnevniku servera. */
export async function POST(request: Request) {
  if (!(await getUser())) return new Response(null, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const text = body && typeof body === "object" && "text" in body ? body.text : null;
  const language = body && typeof body === "object" && "isEnglish" in body && body.isEnglish === true ? "en" : "sr";
  if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT) return new Response(null, { status: 400 });
  try {
    const key = process.env.GOOGLE_TTS_KEY;
    if (!key) throw new Error("Nema GOOGLE_TTS_KEY u .env.local.");
    const sound = await speakGoogle(text, key, language);
    if (!sound) return new Response(null, { status: 204 });
    return new Response(sound, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof VoiceLimitError) return new Response(error.message, { status: 429 });
    console.error("Glas ne radi.", error);
    return new Response(null, { status: 503 });
  }
}
