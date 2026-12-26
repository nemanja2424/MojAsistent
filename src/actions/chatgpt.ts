"use server";

import { revalidatePath } from "next/cache";
import { disconnectChatGpt, finishSignIn, SignInError } from "@/lib/chatgpt";
import { requireSession } from "@/lib/session";
import type { ActionResult } from "@/lib/types";

const NOT_ALLOWED = "Vezom sa ChatGPT-om upravlja samo vlasnik aplikacije.";

/** Prijava sa telefona: OpenAI ga vraća na adresu koja radi samo na računaru, pa se ona nalepi u aplikaciju. */
export async function finishChatGptSignIn(address: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!user.isAdmin) return { error: NOT_ALLOWED };
  const text = String(address).trim();
  if (!URL.canParse(text) || !new URL(text).searchParams.has("state")) {
    return { error: "To nije cela adresa. Treba da počinje sa http://127.0.0.1" };
  }
  try {
    await finishSignIn(new URL(text).searchParams);
  } catch (error) {
    if (error instanceof SignInError) return { error: error.message };
    throw error;
  }
  revalidatePath("/", "layout");
  return {};
}

export async function disconnect(): Promise<ActionResult> {
  const user = await requireSession();
  if (!user.isAdmin) return { error: NOT_ALLOWED };
  await disconnectChatGpt();
  revalidatePath("/", "layout");
  return {};
}
