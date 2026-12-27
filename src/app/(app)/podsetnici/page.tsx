import type { Metadata } from "next";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { ReminderRow } from "@/components/ReminderRow";
import { Collapsed, Section } from "@/components/Section";
import { addDays, formatDay, formatShortDay, type Day } from "@/lib/day";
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

export default async function RemindersPage() {
  const user = await requireSession();
  const now = await getNow();
  const today = dayOf(now);
  const { upcoming, past } = await getReminders(user, now);
  const days = Map.groupBy(firstOfSeries(upcoming), ({ remindAt }) => dayOf(remindAt));

  return (
    <>
      <PageHeader title="Podsetnici" subtitle="Ovde ih upisuješ, a obaveštenja na telefon i računar još nisu povezana." />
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
