import { startSignIn } from "@/lib/chatgpt";
import { getUser } from "@/lib/session";

/** Vodi na OpenAI prijavu. POST, da je ne pokrene učitavanje linka unapred. */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user?.isAdmin) return new Response("ChatGPT povezuje samo vlasnik aplikacije.", { status: 403 });
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() || "http";
  const form = await request.formData();
  const url = await startSignIn(`${protocol}://${request.headers.get("host")}`, form.get("nalog") !== "drugi");
  return new Response(null, { status: 303, headers: { Location: url, "Cache-Control": "no-store" } });
}
