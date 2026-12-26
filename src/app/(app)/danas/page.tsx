import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { HabitCheck } from "@/components/HabitCheck";
import { ItemRow } from "@/components/ItemRow";
import { PageHeader } from "@/components/PageHeader";
import { ReadAloud } from "@/components/ReadAloud";
import { ScopeFilter } from "@/components/ScopeFilter";
import { Collapsed, Section } from "@/components/Section";
import ui from "@/components/ui.module.css";
import { ReportReminder } from "@/components/YesterdayReport";
import { addDays, formatDay, weekday } from "@/lib/day";
import { isDue } from "@/lib/habit-schedule";
import { getHabits } from "@/lib/habits";
import { getDone, getOpenItems } from "@/lib/items";
import { itemDay, sortItems } from "@/lib/plan";
import { getYesterdayReport, isReportNew, summarizeReport } from "@/lib/report";
import { filterHref, inScope, readScope } from "@/lib/scope";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
import { readToday } from "@/lib/speech";

export const metadata: Metadata = { title: "Danas" };

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireSession();
  const { dayEndsAt } = user;
  const scope = readScope((await searchParams).prikaz);
  const today = await getToday(user);
  const [allOpen, allDone, allHabits, report] = await Promise.all([
    getOpenItems(user), getDone(user, today), getHabits(user, today),
    isReportNew(user, today) ? getYesterdayReport(user, today) : null,
  ]);
  const reportSummary = report && summarizeReport(report);
  const openItems = allOpen.filter(inScope(scope));
  const doneItems = allDone.filter(inScope(scope));

  // Ono što je ostalo od ranije stoji u jučerašnjem izveštaju.
  const current = sortItems(openItems.filter((item) => itemDay(item, dayEndsAt) === today), dayEndsAt);
  // Navike su lične, pa ih nema među zajedničkim stvarima.
  const habits = scope === "zajednicko" ? [] : allHabits.filter((habit) => isDue(habit, today));

  return (
    <>
      <PageHeader title="Danas" subtitle={formatDay(today)} />
      <ReadAloud parts={readToday(today, current, habits)} />
      {reportSummary && <ReportReminder summary={reportSummary} />}
      <ScopeFilter path="/danas" scope={scope} />
      {current.length > 0 && (
        <Section title="Obaveze">
          {current.map((item) => (
            <ItemRow key={item.id} item={item} />
          ))}
        </Section>
      )}
      {current.length === 0 && (
        <EmptyState
          title={doneItems.length > 0 ? "Sve za danas je završeno" : "Nema obaveza za danas"}
          text="Novu dodaješ dugmetom Dodaj (+)."
        />
      )}
      {habits.length > 0 && (
        <Section title="Navike">
          {habits.map((habit) => (
            <HabitCheck key={habit.id} habit={habit} />
          ))}
        </Section>
      )}
      {weekday(today) === 7 && (
        <p className={ui.section}>
          <Link href={filterHref("/nedelja", scope)} className={ui.chip}>
            Pregled ove nedelje
          </Link>
        </p>
      )}
      {weekday(today) === 1 && (
        <p className={ui.section}>
          <Link href={filterHref("/nedelja", scope, { od: addDays(today, -7) })} className={ui.chip}>
            Pregled prošle nedelje
          </Link>
        </p>
      )}
      {doneItems.length > 0 && (
        <Collapsed title={`Završeno danas (${doneItems.length})`}>
          {doneItems.map((item) => (
            <ItemRow key={item.id} item={item} />
          ))}
        </Collapsed>
      )}
    </>
  );
}
