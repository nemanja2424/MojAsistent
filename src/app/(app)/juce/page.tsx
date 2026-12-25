import type { Metadata } from "next";
import { EmptyState } from "@/components/EmptyState";
import { HabitCheck } from "@/components/HabitCheck";
import { ItemRow } from "@/components/ItemRow";
import { PageHeader } from "@/components/PageHeader";
import { Section } from "@/components/Section";
import ui from "@/components/ui.module.css";
import { MarkReportSeen } from "@/components/YesterdayReport";
import { formatDay } from "@/lib/day";
import { getYesterdayReport, isReportNew, summarizeReport } from "@/lib/report";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";

export const metadata: Metadata = { title: "Jučerašnji izveštaj" };

export default async function YesterdayPage() {
  const user = await requireSession();
  const today = await getToday(user);
  const report = await getYesterdayReport(user, today);
  const { day, open, done, habits, older } = report;
  const summary = summarizeReport(report);

  return (
    <>
      <PageHeader title="Jučerašnji izveštaj" subtitle={formatDay(day, today)} />
      {isReportNew(user, today) && <MarkReportSeen />}
      {summary ? (
        <p className={ui.muted}>{summary}</p>
      ) : (
        <EmptyState title="Juče nije bilo ničega" text="Nije bilo obaveza ni navika za taj dan." />
      )}
      {open.length > 0 && (
        <Section title="Ostalo" subtitle={String(open.length)}>
          {open.map((item) => (
            <ItemRow key={item.id} item={item} isPast doneOn={day} />
          ))}
        </Section>
      )}
      {done.length > 0 && (
        <Section title="Završeno" subtitle={String(done.length)}>
          {done.map((item) => (
            <ItemRow key={item.id} item={item} doneOn={day} />
          ))}
        </Section>
      )}
      {habits.length > 0 && (
        <Section title="Navike">
          {habits.map((habit) => (
            <HabitCheck key={`${habit.id}-${day}`} habit={habit} day={day} />
          ))}
        </Section>
      )}
      {older.length > 0 && (
        <Section title="Od ranije" subtitle={String(older.length)}>
          {older.map((item) => (
            <ItemRow key={item.id} item={item} showDate isPast />
          ))}
        </Section>
      )}
    </>
  );
}
