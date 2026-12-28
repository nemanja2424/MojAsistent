import "server-only";
import { addDays } from "./day";
import { db, transaction } from "./db";
import { earliestToSend, MAX_LATE_MINUTES, toPushMessage, type DueReminder, type PushMessage, type PushTarget } from "./notification";
import { hasFirebase } from "./firebase";
import { canSendTo, getPushKey, sendPush } from "./push";
import { dayOf, LOCAL_TIME_SQL, nextReminder, timeOf, type LocalTime } from "./reminder";
import type { RepeatRule } from "./repeat";
import { ensureOccurrences } from "./series";
import { getNow } from "./settings";

// Slanje podsetnika. Radi u samoj aplikaciji: pokreće ga `src/instrumentation.ts` kad se server upali.

const MINUTE = 60_000;

type Row = DueReminder & { ownerId: string; isPrivate: boolean; repeat: RepeatRule | null };
type Device = PushTarget & { userId: string };
/** `until`: posle toga je prekasno. */
type Delivery = { target: PushTarget; message: PushMessage; until: number };

/**
 * Uzima podsetnike kojima je došlo vreme i odmah ih upisuje kao poslate, pa nijedan ne može da ode dvaput.
 * Kod onog koji se ponavlja upisuje sledeći put. Ono što kasni više od sat vremena se ne vraća.
 */
async function claimDue(now: LocalTime): Promise<Row[]> {
  const earliest = earliestToSend(now);
  return transaction(async (client) => {
    const { rows } = await client.query<Row>(
      `SELECT r.id, r.title, r.note, ${LOCAL_TIME_SQL("r.remind_at")} AS "remindAt", r.owner_id AS "ownerId", r.is_private AS "isPrivate",
              r.item_id AS "itemId", i.kind, i.due_date AS "dueDate", left(i.due_time::text, 5) AS "dueTime",
              CASE WHEN r.freq IS NOT NULL THEN json_build_object('freq', r.freq, 'weekdays', r.weekdays, 'monthDay', r.month_day, 'endsOn', r.ends_on) END AS repeat
       FROM reminders r LEFT JOIN items i ON i.id = r.item_id
       WHERE r.sent_at IS NULL AND r.remind_at <= $1::timestamp AND (r.freq IS NOT NULL OR r.remind_at >= $2::timestamp)
       ORDER BY r.remind_at, r.id
       FOR UPDATE OF r SKIP LOCKED`,
      [now, earliest],
    );
    for (const { id, repeat, remindAt } of rows) {
      const next = repeat && nextReminder(repeat, addDays(dayOf(remindAt), 1), timeOf(remindAt), now);
      if (next) await client.query("UPDATE reminders SET remind_at = $2 WHERE id = $1", [id, next]);
      else await client.query("UPDATE reminders SET sent_at = now() WHERE id = $1", [id]);
    }
    return rows.filter(({ remindAt }) => remindAt >= earliest);
  });
}

async function getDevices(): Promise<Device[]> {
  const { rows } = await db().query<Device>(
    `SELECT p.endpoint, p.p256dh, p.auth, s.user_id AS "userId"
     FROM push_subscriptions p JOIN sessions s ON s.id = p.session_id WHERE s.expires_at > now()`,
  );
  return rows;
}

/** Koliko dugo servis čuva obaveštenje za uređaj koji je ugašen. */
const KEPT_SECONDS = 12 * 60 * 60;

/** Obaveštenje koje nije podsetnik, na sve uređaje jednog naloga. Ne baca grešku. */
export async function notifyUser(id: string, message: PushMessage) {
  try {
    const devices = (await getDevices()).filter((device) => device.userId === id && canSendTo(device));
    await Promise.all(devices.map((device) => sendPush(device, message, KEPT_SECONDS)));
  } catch (error) {
    console.error("Obaveštenje nije poslato:", (error as Error).message);
  }
}

/** Privatan ide samo vlasniku, a zajednički na uređaje svih naloga. */
async function collect(): Promise<Delivery[]> {
  // Termini se prave i kad danima niko ne otvori aplikaciju.
  await ensureOccurrences();
  const now = await getNow();
  const due = await claimDue(now);
  if (due.length === 0) return [];
  const devices = await getDevices();
  return due.flatMap((reminder) => {
    const message = toPushMessage(reminder, now);
    const lateBy = Date.parse(`${now}Z`) - Date.parse(`${reminder.remindAt}Z`);
    const until = Date.now() + MAX_LATE_MINUTES * MINUTE - lateBy;
    return devices
      .filter(({ userId }) => !reminder.isPrivate || userId === reminder.ownerId)
      .map((target) => ({ target, message, until }));
  });
}

/** Šalje i vraća ono što treba probati ponovo. */
async function deliver(deliveries: Delivery[]): Promise<Delivery[]> {
  const results = await Promise.all(deliveries.map(({ target, message, until }) => sendPush(target, message, (until - Date.now()) / 1000)));
  return deliveries.filter(({ until }, index) => results[index] === "retry" && until > Date.now() + MINUTE);
}

async function run(waiting: Delivery[]) {
  let next = waiting;
  try {
    next = [...waiting, ...(await collect())];
  } catch (error) {
    console.error("Podsetnici nisu provereni:", (error as Error).message);
  }
  try {
    next = await deliver(next);
  } catch (error) {
    console.error("Obaveštenja nisu poslata:", (error as Error).message);
  }
  // Na početku sledećeg minuta. Ako prethodno slanje potraje, ne preklapaju se.
  setTimeout(run, MINUTE - (Date.now() % MINUTE), next);
}

const globalForNotifier = globalThis as unknown as { isNotifying?: boolean };

export function startNotifier() {
  if (globalForNotifier.isNotifying) return;
  if (!getPushKey() && !hasFirebase()) return console.log("Podsetnici se ne šalju: na ovom serveru nema ključeva za slanje.");
  globalForNotifier.isNotifying = true;
  void run([]);
}
