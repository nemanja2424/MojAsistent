"use server";

import { revalidatePath } from "next/cache";
import { connectDocs, disconnectDocs } from "@/lib/asi-docs";
import { requireSession } from "@/lib/session";
import type { ActionResult } from "@/lib/types";

const MAX_KEY = 500;

/** Svako povezuje svoj nalog, svojim ključem. */
export async function connectAsiDocs(input: string): Promise<ActionResult> {
  const user = await requireSession();
  // Iz uputstva se lako kopira i reč ispred ključa.
  const key = String(input).trim().replace(/^Bearer\s+/i, "");
  if (!key) return { error: "Nalepi ključ iz ASI Docs-a." };
  if (key.length > MAX_KEY || !/^[\x21-\x7e]+$/.test(key)) return { error: "To ne izgleda kao ključ. Kopiraj ga ponovo iz ASI Docs-a." };
  const { error } = await connectDocs(user, key);
  if (error) return { error };
  revalidatePath("/", "layout");
  return {};
}

export async function disconnectAsiDocs(): Promise<ActionResult> {
  await disconnectDocs(await requireSession());
  revalidatePath("/", "layout");
  return {};
}
