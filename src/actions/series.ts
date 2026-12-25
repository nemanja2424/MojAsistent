"use server";

import { revalidatePath } from "next/cache";
import { addDays, logicalDay } from "@/lib/day";
import { db } from "@/lib/db";
import type { RepeatRule } from "@/lib/repeat";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
import type { ActionResult, ItemInput } from "@/lib/types";
import { checkItem, checkRepeat, isDay, isId } from "@/lib/validation";

const MISSING = "Ovo ponavljanje više ne postoji.";

const done = (): ActionResult => {
  revalidatePath("/", "layout");
  return {};
};

/** Termini se prave pri sledećem čitanju, u `ensureOccurrences`. */
export async function createSeries(input: ItemInput, repeat: RepeatRule): Promise<ActionResult> {
  const user = await requireSession();
  const item = checkItem(input);
  if (item.error !== undefined) return { error: item.error };
  const rule = checkRepeat(repeat);
  if (rule.error !== undefined) return { error: rule.error };
  const { kind, title, note, isPrivate, areaId, dueDate, dueTime, endTime } = item.value;
  if (!dueDate) return { error: "Izaberi od kog datuma se ponavlja." };
  const startsOn = logicalDay(dueDate, dueTime, user.dayEndsAt);
  const { freq, weekdays, monthDay, endsOn } = rule.value;
  if (endsOn && endsOn < startsOn) return { error: "Ponavljanje ne može da se završi pre nego što počne." };
  await db().query(
    `INSERT INTO series (owner_id, kind, title, note, is_private, area_id, "time", end_time,
                         freq, weekdays, month_day, starts_on, ends_on, generated_until)
     VALUES ($1, $2, $3, $4, $5,
             (SELECT a.id FROM areas a WHERE a.id = $6 AND (a.owner_id IS NULL OR a.owner_id = $1)),
             $7, $8, $9, $10, $11, $12::date, $13, $12::date - 1)`,
    [user.id, kind, title, note, isPrivate, areaId, dueTime, endTime, freq, weekdays, monthDay, startsOn, endsOn],
  );
  return done();
}

/** Od postojeće otvorene obaveze pravi stalnu. Ona ostaje na svom datumu kao prvi termin. */
export async function repeatItem(itemId: string, input: ItemInput, repeat: RepeatRule): Promise<ActionResult> {
  const user = await requireSession();
  const item = checkItem(input);
  if (item.error !== undefined) return { error: item.error };
  const rule = checkRepeat(repeat);
  if (rule.error !== undefined) return { error: rule.error };
  if (!isId(itemId)) return { error: "Ova stavka više ne postoji." };
  const { kind, title, note, isPrivate, areaId, dueDate, dueTime, endTime } = item.value;
  if (!dueDate) return { error: "Izaberi od kog datuma se ponavlja." };
  const startsOn = logicalDay(dueDate, dueTime, user.dayEndsAt);
  const { freq, weekdays, monthDay, endsOn } = rule.value;
  if (endsOn && endsOn <= startsOn) return { error: "Kraj ponavljanja mora da bude posle ovog termina." };
  // Za obavezu iz prošlosti ne prave se termini koji su već prošli.
  const yesterday = addDays(await getToday(user), -1);
  const { rowCount } = await db().query(
    `WITH target AS (
       SELECT id FROM items WHERE id = $2 AND owner_id = $1 AND status = 'open' AND series_id IS NULL FOR UPDATE
     ), rule AS (
       INSERT INTO series (owner_id, kind, title, note, is_private, area_id, "time", end_time,
                           freq, weekdays, month_day, starts_on, ends_on, generated_until)
       SELECT $1, $3, $4, $5, $6::boolean,
              (SELECT a.id FROM areas a WHERE a.id = $7 AND (a.owner_id IS NULL OR a.owner_id = $1)),
              $8::time, $9::time, $10, $11::int[], $12::int, $13::date, $14::date, greatest($13::date, $15::date)
       FROM target
       RETURNING id, area_id
     )
     UPDATE items i SET kind = $3, title = $4, note = $5, is_private = $6, area_id = rule.area_id,
       due_date = $16, due_time = $8, end_time = $9, series_id = rule.id, occurrence_date = $13::date
     FROM target, rule WHERE i.id = target.id`,
    [
      user.id, itemId, kind, title, note, isPrivate, areaId, dueTime, endTime, freq, weekdays, monthDay, startsOn, endsOn,
      yesterday, dueDate,
    ],
  );
  return rowCount === 1 ? done() : { error: "Ova stavka je u međuvremenu zatvorena ili se već ponavlja." };
}

/** Menja ovaj termin, pravilo i sve naredne otvorene termine. Datum se menja samo ovom terminu. */
export async function updateFollowing(itemId: string, input: ItemInput): Promise<ActionResult> {
  const user = await requireSession();
  const checked = checkItem(input);
  if (checked.error !== undefined) return { error: checked.error };
  if (!isId(itemId)) return { error: MISSING };
  const item = checked.value;
  if (!item.dueDate) return { error: "Za izmenu narednih termina ostavi i datum." };
  const { rowCount } = await db().query(
    `WITH target AS (
       SELECT i.id, i.series_id, i.occurrence_date, o.day_ends_at,
              CASE WHEN s.owner_id = $1 THEN $9::boolean ELSE s.is_private END AS is_private,
              CASE
                WHEN $10::bigint IS NULL AND EXISTS (SELECT 1 FROM areas x WHERE x.id = i.area_id AND x.owner_id <> $1)
                  THEN i.area_id
                ELSE (SELECT a.id FROM areas a WHERE a.id = $10::bigint AND (a.owner_id IS NULL OR a.owner_id = $1))
              END AS area_id
       FROM items i JOIN series s ON s.id = i.series_id JOIN users o ON o.id = s.owner_id
       WHERE i.id = $2 AND (i.owner_id = $1 OR NOT i.is_private) AND (s.owner_id = $1 OR NOT s.is_private)
     ), rule AS (
       UPDATE series s SET kind = $3, title = $4, note = $5, "time" = $7::time, end_time = $8::time,
                           is_private = t.is_private, area_id = t.area_id
       FROM target t WHERE s.id = t.series_id
     )
     UPDATE items i SET kind = $3, title = $4, note = $5, due_time = $7::time, end_time = $8::time,
       is_private = t.is_private, area_id = t.area_id,
       due_date = CASE
         WHEN i.id = t.id THEN $6::date
         -- Termin koji je ranije pomeren zadržava svoj datum.
         WHEN i.due_date IS NULL
              OR i.due_date = i.occurrence_date + CASE WHEN i.due_time < t.day_ends_at THEN 1 ELSE 0 END
           THEN i.occurrence_date + CASE WHEN $7::time < t.day_ends_at THEN 1 ELSE 0 END
         ELSE i.due_date
       END
     FROM target t
     WHERE i.series_id = t.series_id AND (i.owner_id = $1 OR NOT i.is_private)
       AND (i.id = t.id OR (i.occurrence_date > t.occurrence_date AND i.status = 'open'))`,
    [
      user.id, itemId, item.kind, item.title, item.note, item.dueDate, item.dueTime, item.endTime, item.isPrivate, item.areaId,
    ],
  );
  return rowCount ? done() : { error: MISSING };
}

/** Prekida ponavljanje posle dana `lastDay` i briše otvorene termine posle njega. Završeni ostaju. */
export async function stopSeries(id: string, lastDay: string): Promise<ActionResult> {
  const user = await requireSession();
  if (!isId(id) || !isDay(lastDay)) return { error: MISSING };
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const { rowCount } = await client.query("SELECT 1 FROM series WHERE id = $1 AND owner_id = $2 FOR UPDATE", [
      id, user.id,
    ]);
    if (rowCount !== 1) {
      await client.query("ROLLBACK");
      return { error: MISSING };
    }
    await client.query("DELETE FROM items WHERE series_id = $1 AND occurrence_date > $2 AND status = 'open'", [id, lastDay]);
    await client.query("DELETE FROM series WHERE id = $1 AND starts_on > $2", [id, lastDay]);
    await client.query("UPDATE series SET ends_on = least(coalesce(ends_on, $2::date), $2::date) WHERE id = $1", [id, lastDay]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return done();
}
