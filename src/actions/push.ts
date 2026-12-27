"use server";

import { revalidatePath } from "next/cache";
import { transaction, db } from "@/lib/db";
import { checkPushTarget } from "@/lib/notification";
import { canSendTo, getPushTarget, sendPush } from "@/lib/push";
import { requireSession } from "@/lib/session";
import type { ActionResult } from "@/lib/types";

const NOT_READY = { error: "Slanje obaveštenja još nije podešeno na serveru." };
const TEST_SECONDS = 60;

const done = (): ActionResult => {
  revalidatePath("/", "layout");
  return {};
};

/** Uključuje obaveštenja za uređaj sa kog je pozvano. */
export async function turnOnPush(input: unknown): Promise<ActionResult> {
  const user = await requireSession();
  const target = checkPushTarget(input);
  if (!target) return { error: "Ovaj uređaj nije podržan. Probaj Chrome, Edge, Firefox ili Safari." };
  if (!canSendTo(target)) return NOT_READY;
  await transaction(async (client) => {
    // Isti uređaj je možda ranije bio prijavljen na drugi nalog.
    await client.query("DELETE FROM push_subscriptions WHERE session_id = $1 OR endpoint = $2", [user.sessionId, target.endpoint]);
    await client.query("INSERT INTO push_subscriptions (session_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)", [
      user.sessionId, target.endpoint, target.p256dh, target.auth,
    ]);
  });
  return done();
}

export async function turnOffPush(): Promise<ActionResult> {
  const user = await requireSession();
  await db().query("DELETE FROM push_subscriptions WHERE session_id = $1", [user.sessionId]);
  return done();
}

/** Probno obaveštenje, samo na ovaj uređaj. */
export async function testPush(): Promise<ActionResult> {
  const user = await requireSession();
  const target = await getPushTarget(user);
  if (target && !canSendTo(target)) return NOT_READY;
  const result = target
    ? await sendPush(target, { title: "MojAsistent", body: "Obaveštenja rade na ovom uređaju.", url: "/podsetnici", tag: "proba" }, TEST_SECONDS)
    : "gone";
  if (result === "sent") return {};
  if (result === "gone") return { error: "Ovaj uređaj više ne prima obaveštenja. Isključi ih, pa uključi ponovo." };
  return { error: "Obaveštenje nije poslato. Pokušaj ponovo malo kasnije." };
}
