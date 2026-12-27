"use server";

import { revalidatePath } from "next/cache";
import { addDays, logicalDay } from "@/lib/day";
import { db } from "@/lib/db";
import { remindAt } from "@/lib/reminder";
import type { RepeatRule } from "@/lib/repeat";
import { changeFollowing, endSeries, startRepeating } from "@/lib/series";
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
                         freq, weekdays, month_day, starts_on, ends_on, generated_until, remind_days, remind_time)
     VALUES ($1, $2, $3, $4, $5,
             (SELECT a.id FROM areas a WHERE a.id = $6 AND (a.owner_id IS NULL OR a.owner_id = $1)),
             $7, $8, $9, $10, $11, $12::date, $13, $12::date - 1, $14::timestamp::date - $15::date, $14::timestamp::time)`,
    [
      user.id, kind, title, note, isPrivate, areaId, dueTime, endTime, freq, weekdays, monthDay, startsOn, endsOn,
      remindAt(item.value.reminder, item.value), dueDate,
    ],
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
  const { dueDate, dueTime } = item.value;
  if (!dueDate) return { error: "Izaberi od kog datuma se ponavlja." };
  const startsOn = logicalDay(dueDate, dueTime, user.dayEndsAt);
  const { endsOn } = rule.value;
  if (endsOn && endsOn <= startsOn) return { error: "Kraj ponavljanja mora da bude posle ovog termina." };
  // Za obavezu iz prošlosti ne prave se termini koji su već prošli.
  const yesterday = addDays(await getToday(user), -1);
  const seriesId = await startRepeating(db(), user.id, itemId, item.value, rule.value, startsOn, yesterday);
  return seriesId ? done() : { error: "Ova stavka je u međuvremenu zatvorena ili se već ponavlja." };
}

/** Menja ovaj termin, pravilo i sve naredne otvorene termine. Datum se menja samo ovom terminu. */
export async function updateFollowing(itemId: string, input: ItemInput): Promise<ActionResult> {
  const user = await requireSession();
  const checked = checkItem(input);
  if (checked.error !== undefined) return { error: checked.error };
  if (!isId(itemId)) return { error: MISSING };
  const item = checked.value;
  if (!item.dueDate) return { error: "Za izmenu narednih termina ostavi i datum." };
  const count = await changeFollowing(db(), user.id, itemId, item);
  return count > 0 ? done() : { error: MISSING };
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
    await endSeries(client, id, lastDay);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return done();
}
