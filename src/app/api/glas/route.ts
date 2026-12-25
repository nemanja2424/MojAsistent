import { speakGoogle, VoiceLimitError } from "@/lib/google-voice";
import { getUser } from "@/lib/session";
import { MAX_TITLE } from "@/lib/validation";
import { speak } from "@/lib/voice";

/** Naslov, uz vreme i vrstu koji se čitaju ispred njega. */
const MAX_TEXT = MAX_TITLE + 100;

/** Čita jednu rečenicu. POST, da naziv obaveze ne ostane u adresi i dnevniku servera. */
export async function POST(request: Request) {
  if (!(await getUser())) return new Response(null, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const text = body && typeof body === "object" && "text" in body ? body.text : null;
  if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT) return new Response(null, { status: 400 });
  try {
    // Bez Google ključa čita Dragana, sa našeg servera.
    const key = process.env.GOOGLE_TTS_KEY;
    const sound = key ? await speakGoogle(text, key) : await speak(text);
    if (!sound) return new Response(null, { status: 204 });
    const type = key ? "audio/mpeg" : "audio/wav";
    return new Response(sound, { headers: { "Content-Type": type, "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof VoiceLimitError) return new Response(error.message, { status: 429 });
    console.error("Glas ne radi. Proveri GOOGLE_TTS_KEY, a za Draganu pokreni: npm run glas", error);
    return new Response(null, { status: 503 });
  }
}
