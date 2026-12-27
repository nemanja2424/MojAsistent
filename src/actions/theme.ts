"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireSession } from "@/lib/session";
import { isTheme, THEME_COOKIE, type Theme } from "@/lib/theme";
import type { ActionResult } from "@/lib/types";

const YEAR = 365 * 24 * 60 * 60;

export async function setTheme(theme: Theme): Promise<ActionResult> {
  await requireSession();
  if (!isTheme(theme)) return { error: "Ova tema ne postoji." };
  (await cookies()).set(THEME_COOKIE, theme, { httpOnly: true, sameSite: "lax", path: "/", maxAge: YEAR });
  revalidatePath("/", "layout");
  return {};
}
