"use server";

import { revalidatePath } from "next/cache";
import { cancelChange, ChangeError, confirmChange, undoChange } from "@/lib/changes";
import { requireSession, type User } from "@/lib/session";
import { getToday } from "@/lib/settings";
import type { ActionResult } from "@/lib/types";
import { isId } from "@/lib/validation";

async function attempt(id: string, work: (user: User) => Promise<void>): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id)) return { error: "Ova izmena više nije dostupna." };
  try {
    await work(user);
  } catch (error) {
    if (error instanceof ChangeError) return { error: error.forUser };
    throw error;
  }
  revalidatePath("/", "layout");
  return {};
}

/** „Poništi“ ispod Rajkinog odgovora. */
export async function undoRajkaChange(id: string): Promise<ActionResult> {
  return attempt(id, (user) => undoChange(user, id));
}

/** „Potvrdi“ */
export async function confirmRajkaChange(id: string): Promise<ActionResult> {
  return attempt(id, async (user) => confirmChange(user, id, await getToday(user)));
}

/** „Odustani“ */
export async function cancelRajkaChange(id: string): Promise<ActionResult> {
  return attempt(id, (user) => cancelChange(user, id));
}
