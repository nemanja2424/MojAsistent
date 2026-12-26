import { finishSignIn, SignInError } from "@/lib/chatgpt";

const HEADERS = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

/**
 * OpenAI ovde vraća pregledač posle prijave, uvek na 127.0.0.1, pa kolačića za prijavu u aplikaciju nema.
 * Umesto njega važi jednokratni `state`, koji dobija samo onaj ko je prijavu pokrenuo.
 */
export async function GET(request: Request) {
  const go = (origin: string, query = "") =>
    new Response(null, { status: 303, headers: { ...HEADERS, Location: `${origin}/podesavanja/chatgpt${query}` } });
  try {
    return go(await finishSignIn(new URL(request.url).searchParams));
  } catch (error) {
    if (!(error instanceof SignInError)) throw error;
    if (error.origin) return go(error.origin, `?${new URLSearchParams({ greska: error.message })}`);
    return new Response(error.message, { status: 400, headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
  }
}
