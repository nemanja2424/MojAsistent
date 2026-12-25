import type { Metadata } from "next";
import { BulkProvider } from "@/components/Bulk";
import { EmptyState } from "@/components/EmptyState";
import { HabitWeek } from "@/components/HabitWeek";
import { ItemRow } from "@/components/ItemRow";
import { MoveForward } from "@/components/MoveForward";
import { PageHeader } from "@/components/PageHeader";
import { PeriodNav } from "@/components/PeriodNav";
import { PlanTabs } from "@/components/PlanTabs";
import { ScopeFilter } from "@/components/ScopeFilter";
import { Collapsed, Section } from "@/components/Section";
import { addDays, formatWeek, startOfWeek, weekday } from "@/lib/day";
import { getHabits } from "@/lib/habits";
import { getDone, getOpenItems } from "@/lib/items";
import { itemDay, sortItems } from "@/lib/plan";
import { filterHref, inScope, readScope } from "@/lib/scope";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
import { isDay } from "@/lib/validation";

export const metadata: Metadata = { title: "Pregled nedelje" };

export default async function WeekPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireSession();
  const { dayEndsAt } = user;
  const [{ od, prikaz }, today] = await Promise.all([searchParams, getToday(user)]);
  const scope = readScope(prikaz);
  const thisWeek = startOfWeek(today);
  const asked = isDay(od) ? startOfWeek(od) : thisWeek;
  const monday = asked < thisWeek ? asked : thisWeek;
  const isCurrent = monday === thisWeek;
  const sunday = addDays(monday, 6);
  const [allOpen, allDone, allHabits] = await Promise.all([
    getOpenItems(user), getDone(user, monday, addDays(monday, 7)), getHabits(user, monday),
  ]);

  const done = allDone.filter(inScope(scope));
  const open = sortItems(allOpen.filter(inScope(scope)), dayEndsAt)
    .map((item) => ({ item, day: itemDay(item, dayEndsAt) }))
    .filter(({ day }) => day !== null && day >= monday && day <= sunday);
  // Nedeljom se svodi cela nedelja, pa je i današnje među nezavršenim.
  const isLeft = (day: string | null) => day !== null && (day < today || (day === today && weekday(today) === 7));
  const left = open.filter(({ day }) => isLeft(day)).map(({ item }) => item);
  const coming = open.filter(({ day }) => !isLeft(day)).map(({ item }) => item);
  // Navike su lične, pa ih nema među zajedničkim stvarima.
  const habits =
    scope === "zajednicko"
      ? []
      : allHabits.filter(({ startedOn, days }) => startedOn <= sunday || days.some((day) => day >= monday && day <= sunday));

  const weekLink = (offset: number, label: string) => {
    const day = addDays(monday, offset);
    return isDay(day) ? { href: filterHref("/plan/nedelja", scope, { od: day }), label } : null;
  };

  return (
    <>
      <PageHeader title="Plan" />
      <PlanTabs current="/plan/nedelja" scope={scope} />
      <ScopeFilter path="/plan/nedelja" scope={scope} params={{ od: isCurrent ? undefined : monday }} />
      <PeriodNav
        title={formatWeek(monday, today)}
        previous={weekLink(-7, "Prethodna nedelja")}
        next={isCurrent ? null : weekLink(7, "Sledeća nedelja")}
      />
      {left.length === 0 && coming.length === 0 && (
        <EmptyState
          title={done.length > 0 ? "Sve je završeno" : "Nema obaveza u ovoj nedelji"}
          text={done.length > 0 ? "Ništa nije ostalo iz ove nedelje." : "Ovde se vidi šta je završeno, a šta je ostalo."}
        />
      )}
      <BulkProvider
        key={monday}
        items={[...left, ...coming]}
        selectIds={[...left, ...coming].map((item) => item.id)}
      >
        {left.length > 0 && (
          <>
            <Section title="Nije završeno" subtitle={String(left.length)} selectIds={left.map((item) => item.id)}>
              {left.map((item) => (
                <ItemRow key={item.id} item={item} showDate showKind isSelectable />
              ))}
            </Section>
            <MoveForward
              items={left}
              from={isCurrent ? addDays(monday, 7) : today}
              label={isCurrent ? "Prebaci u sledeću nedelju" : "Prebaci unapred"}
            />
          </>
        )}
        {coming.length > 0 && (
          <Section title="Još ove nedelje" subtitle={String(coming.length)} selectIds={coming.map((item) => item.id)}>
            {coming.map((item) => (
              <ItemRow key={item.id} item={item} showDate showKind isSelectable />
            ))}
          </Section>
        )}
      </BulkProvider>
      {habits.length > 0 && (
        <Section title="Navike">
          {habits.map((habit) => (
            <HabitWeek key={habit.id} habit={habit} monday={monday} />
          ))}
        </Section>
      )}
      {done.length > 0 && (
        <Collapsed title={`Završeno (${done.length})`}>
          {done.map((item) => (
            <ItemRow key={item.id} item={item} showDate showKind />
          ))}
        </Collapsed>
      )}
    </>
  );
}
