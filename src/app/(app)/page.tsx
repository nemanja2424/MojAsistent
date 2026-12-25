import type { Metadata } from "next";
import { EmptyState } from "@/components/EmptyState";
import { HabitCheck } from "@/components/HabitCheck";
import { ItemRow } from "@/components/ItemRow";
import { PageHeader } from "@/components/PageHeader";
import { ScopeFilter } from "@/components/ScopeFilter";
import { Collapsed, Section } from "@/components/Section";
import { formatDay } from "@/lib/day";
import { isDue } from "@/lib/habit-schedule";
import { getHabits } from "@/lib/habits";
import { getDoneToday, getOpenItems } from "@/lib/items";
import { itemDay, sortItems } from "@/lib/plan";
import { inScope, readScope } from "@/lib/scope";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";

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
  const [allOpen, allDone, allHabits] = await Promise.all([
    getOpenItems(user), getDoneToday(user, today), getHabits(user, today),
  ]);
  const openItems = allOpen.filter(inScope(scope));
  const doneItems = allDone.filter(inScope(scope));

  const dated = sortItems(openItems, dayEndsAt).map((item) => ({ item, day: itemDay(item, dayEndsAt) }));
  const past = dated.filter(({ day }) => day !== null && day < today);
  const current = dated.filter(({ day }) => day === today);
  // Navike su lične, pa ih nema među zajedničkim stvarima.
  const habits = scope === "zajednicko" ? [] : allHabits.filter((habit) => isDue(habit, today));

  return (
    <>
      <PageHeader title="Danas" subtitle={formatDay(today)} />
      <ScopeFilter path="/" scope={scope} />
      {past.length > 0 && (
        <Section title="Prošlo">
          {past.map(({ item }) => (
            <ItemRow key={item.id} item={item} showDate showKind isPast />
          ))}
        </Section>
      )}
      {current.length > 0 && (
        <Section title="Obaveze">
          {current.map(({ item }) => (
            <ItemRow key={item.id} item={item} showKind />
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
      {doneItems.length > 0 && (
        <Collapsed title={`Završeno danas (${doneItems.length})`}>
          {doneItems.map((item) => (
            <ItemRow key={item.id} item={item} showKind />
          ))}
        </Collapsed>
      )}
    </>
  );
}
