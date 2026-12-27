import type { Metadata } from "next";
import Link from "next/link";
import { openRef } from "@/actions/planner";
import { EmptyState } from "@/components/EmptyState";
import { OpenedReminder } from "@/components/OpenedReminder";
import { PageHeader } from "@/components/PageHeader";
import { ReminderRow } from "@/components/ReminderRow";
import { Collapsed, Section } from "@/components/Section";
import styles from "@/components/reminders.module.css";
import { addDays, formatDay, formatShortDay, type Day } from "@/lib/day";
import { getPushTarget } from "@/lib/push";
import { dayOf } from "@/lib/reminder";
import { firstOfSeries, getReminders } from "@/lib/reminders";
import { requireSession } from "@/lib/session";
import { getNow } from "@/lib/settings";

export const metadata: Metadata = { title: "Podsetnici" };

/** Dani su pravi datumi, bez pravila o kraju dana, jer podsetnik stiže po satu. */
function nameDay(day: Day, today: Day): { title: string; subtitle?: string } {
  if (day === today) return { title: "Danas", subtitle: formatShortDay(day, today) };
  if (day === addDays(today, 1)) return { title: "Sutra", subtitle: formatShortDay(day, today) };
  const title = formatDay(day, today);
  return { title: title[0].toUpperCase() + title.slice(1) };
}

/** Obaveštenje otvara `?obaveza=12` ili `?podsetnik=5`. */
export default async function RemindersPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireSession();
  const [{ obaveza, podsetnik }, now] = await Promise.all([searchParams, getNow()]);
  const today = dayOf(now);
  const [{ upcoming, past }, target, opened] = await Promise.all([
    getReminders(user, now),
    getPushTarget(user),
    typeof obaveza === "string" ? openRef("task", obaveza) : typeof podsetnik === "string" ? openRef("reminder", podsetnik) : null,
  ]);
  const days = Map.groupBy(firstOfSeries(upcoming), ({ remindAt }) => dayOf(remindAt));

  return (
    <>
      <PageHeader title="Podsetnici" />
      {!target && (
        <p className={styles.off}>
          Na ovom uređaju ne stižu obaveštenja. <Link href="/podesavanja/obavestenja">Uključi ih</Link>
        </p>
      )}
      {opened && "error" in opened && <p className={styles.off}>{opened.error}</p>}
      {opened && ("item" in opened || "reminder" in opened) && <OpenedReminder key={`${obaveza}-${podsetnik}`} opened={opened} />}
      {days.size === 0 && (
        <EmptyState title="Nema podsetnika" text="Dodaj ga dugmetom +, ili uključi Podsetnik kad praviš ili menjaš obavezu." />
      )}
      {[...days].map(([day, reminders]) => (
        <Section key={day} {...nameDay(day, today)}>
          {reminders.map((reminder) => (
            <ReminderRow key={reminder.id} reminder={reminder} today={today} />
          ))}
        </Section>
      ))}
      {past.length > 0 && (
        <Collapsed title="Prošli">
          {past.map((reminder) => (
            <ReminderRow key={reminder.id} reminder={reminder} today={today} isPast />
          ))}
        </Collapsed>
      )}
    </>
  );
}
