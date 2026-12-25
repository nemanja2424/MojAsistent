import type { Metadata } from "next";
import { MonthCalendar } from "@/components/MonthCalendar";
import { PageHeader } from "@/components/PageHeader";
import { PeriodNav } from "@/components/PeriodNav";
import styles from "@/components/plan.module.css";
import { PlanTabs } from "@/components/PlanTabs";
import { ScopeFilter } from "@/components/ScopeFilter";
import { addDays, addMonths, endOfMonth, formatMonth, formatShortDay } from "@/lib/day";
import { getItemsBetween } from "@/lib/items";
import { filterHref, inScope, readScope } from "@/lib/scope";
import { getSeries, SERIES_DAYS } from "@/lib/series";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
import { isDay } from "@/lib/validation";

export const metadata: Metadata = { title: "Mesec" };

export default async function MonthPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireSession();
  const [{ mesec, prikaz }, today] = await Promise.all([searchParams, getToday(user)]);
  const scope = readScope(prikaz);
  const wanted = `${mesec}-01`;
  const firstDay = isDay(wanted) ? wanted : `${today.slice(0, 7)}-01`;
  const lastDay = endOfMonth(firstDay);
  // Obaveza posle ponoći ima sledeći datum, a vidi se pod prethodnim danom.
  const [items, series] = await Promise.all([getItemsBetween(user, firstDay, addDays(lastDay, 1)), getSeries(user)]);

  const monthLink = (offset: number) => {
    const day = addMonths(firstDay, offset);
    const params = { mesec: day.slice(0, 7) };
    return isDay(day) ? { href: filterHref("/plan/mesec", scope, params), label: formatMonth(day, today) } : null;
  };
  const generatedTo = addDays(today, SERIES_DAYS);

  return (
    <>
      <PageHeader title="Plan" />
      <PlanTabs current="/plan/mesec" scope={scope} />
      <ScopeFilter path="/plan/mesec" scope={scope} params={{ mesec: firstDay.slice(0, 7) }} />
      <PeriodNav title={formatMonth(firstDay, today)} previous={monthLink(-1)} next={monthLink(1)} />
      <MonthCalendar key={firstDay} firstDay={firstDay} items={items.filter(inScope(scope))} />
      {series.length > 0 && lastDay > generatedTo && (
        <p className={styles.note}>Stalne obaveze se vide do {formatShortDay(generatedTo, today)}. Kasnije se dodaju same.</p>
      )}
    </>
  );
}
