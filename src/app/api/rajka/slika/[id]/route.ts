import { getImage } from "@/lib/chats";
import { getUser } from "@/lib/session";
import { isId } from "@/lib/validation";

/** Slika priložena uz pitanje, za one koji vide taj chat. */
export async function GET(_request: Request, { params }: RouteContext<"/api/rajka/slika/[id]">) {
  const [user, { id }] = await Promise.all([getUser(), params]);
  const image = user && isId(id) ? await getImage(user, id) : null;
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image), {
    // Kratko, da slika nestane i kad chat postane privatan.
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
