"use server";

import { revalidatePath } from "next/cache";
import { repeatJob, stopJob, wakeJobs } from "@/lib/jobs";
import { requireSession } from "@/lib/session";
import type { ActionResult } from "@/lib/types";
import { isId } from "@/lib/validation";

const GONE = "Ovaj posao se u međuvremenu promenio. Osveži stranu.";

const finish = (isDone: boolean): ActionResult => {
  if (!isDone) return { error: GONE };
  revalidatePath("/", "layout");
  return {};
};

export async function cancelJob(id: string): Promise<ActionResult> {
  const user = await requireSession();
  return finish(isId(id) && (await stopJob(user, id)));
}

export async function retryJob(id: string): Promise<ActionResult> {
  const user = await requireSession();
  const isDone = isId(id) && (await repeatJob(user, id));
  if (isDone) wakeJobs();
  return finish(isDone);
}
