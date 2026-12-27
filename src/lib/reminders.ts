import "server-only";
import { db } from "./db";
import { dayOf, LOCAL_TIME_SQL, nextReminder, timeOf, type LocalTime } from "./reminder";
import { ensureOccurrences } from "./series";
import type { User } from "./session";
import type { Reminder } from "./types";

// Svi podsetnici su u tabeli `reminders`. Red uz obavezu pravi i menja okidač u bazi, a samostalni se menjaju ovde i u `changes.ts`.

const SELECT_REMINDER = `
  SELECT r.id, r.title, r.note, ${LOCAL_TIME_SQL("r.remind_at")} AS "remindAt", r.is_private AS "isPrivate",
         r.owner_id AS "ownerId", o.name AS "ownerName", r.item_id AS "itemId", i.series_id AS "seriesId",
         CASE WHEN r.freq IS NOT NULL THEN json_build_object('freq', r.freq, 'weekdays', r.weekdays, 'monthDay', r.month_day, 'endsOn', r.ends_on) END AS repeat
  FROM reminders r JOIN users o ON o.id = r.owner_id LEFT JOIN items i ON i.id = r.item_id`;
/** $1 je nalog koji gleda. */
const IS_VISIBLE = "(r.owner_id = $1 OR NOT r.is_private)";

export const PAST_LIMIT = 30;

const byTime = (one: Reminder, other: Reminder) => (one.remindAt === other.remindAt ? 0 : one.remindAt < other.remindAt ? -1 : 1);

/** Budući, i poslednji prošli, najviše `pastLimit`. `isShared` izostavlja sve privatne. */
export async function getReminders(user: User, now: LocalTime, isShared = false, pastLimit = PAST_LIMIT): Promise<{ upcoming: Reminder[]; past: Reminder[] }> {
  await ensureOccurrences();
  const [{ rows }, { rows: past }] = await Promise.all([
    db().query<Reminder>(
      `${SELECT_REMINDER} WHERE ${IS_VISIBLE} AND NOT ($3::boolean AND r.is_private) AND r.sent_at IS NULL AND (r.freq IS NOT NULL OR r.remind_at > $2::timestamp)`,
      [user.id, now, isShared],
    ),
    db().query<Reminder>(
      `${SELECT_REMINDER} WHERE ${IS_VISIBLE} AND NOT ($3::boolean AND r.is_private) AND (r.sent_at IS NOT NULL OR (r.freq IS NULL AND r.remind_at <= $2::timestamp))
       ORDER BY r.remind_at DESC, r.id DESC LIMIT $4`,
      [user.id, now, isShared, pastLimit],
    ),
  ]);
  const upcoming: Reminder[] = [];
  for (const reminder of rows) {
    const { repeat, remindAt } = reminder;
    // U bazi je sledeći put. Kad je prošao, a nije pomeren, vidi se onaj posle njega.
    const next = repeat && remindAt <= now ? nextReminder(repeat, dayOf(remindAt), timeOf(remindAt), now) : remindAt;
    if (next) upcoming.push({ ...reminder, remindAt: next });
    else past.push(reminder);
  }
  return { upcoming: upcoming.sort(byTime), past: past.sort(byTime).reverse() };
}

/** Od termina iste stalne obaveze ostaje samo prvi. */
export function firstOfSeries(reminders: Reminder[]): Reminder[] {
  const seen = new Set<string>();
  return reminders.filter(({ seriesId }) => !seriesId || (!seen.has(seriesId) && seen.add(seriesId)));
}

/** Samo samostalan. Podsetnik uz obavezu se otvara i menja u njoj. */
export async function getReminder(user: User, id: string, now: LocalTime): Promise<Reminder | null> {
  const { rows } = await db().query<Reminder>(`${SELECT_REMINDER} WHERE r.id = $2 AND r.item_id IS NULL AND ${IS_VISIBLE}`, [user.id, id]);
  if (rows.length === 0) return null;
  const [reminder] = rows;
  const { repeat, remindAt } = reminder;
  const next = repeat && remindAt <= now ? nextReminder(repeat, dayOf(remindAt), timeOf(remindAt), now) : null;
  return next ? { ...reminder, remindAt: next } : reminder;
}

/** Nazivi samostalnih podsetnika koje ovaj nalog vidi. */
export async function getReminderNames(user: User, ids: string[]): Promise<{ id: string; title: string; day: string }[]> {
  if (ids.length === 0) return [];
  const { rows } = await db().query<{ id: string; title: string; day: string }>(
    `SELECT r.id, r.title, r.remind_at::date AS day FROM reminders r WHERE r.id = ANY ($2::bigint[]) AND r.item_id IS NULL AND ${IS_VISIBLE}`,
    [user.id, ids],
  );
  return rows;
}
