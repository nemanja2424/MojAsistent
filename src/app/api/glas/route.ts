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
    const wav = await speak(text);
    if (!wav) return new Response(null, { status: 204 });
    return new Response(wav, { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Glas ne radi. Ako nije preuzet, pokreni: npm run glas", error);
    return new Response(null, { status: 503 });
  }
}
