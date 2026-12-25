import type { Metadata } from "next";
import { EmptyState } from "@/components/EmptyState";
import { HabitCheck } from "@/components/HabitCheck";
import { ItemRow } from "@/components/ItemRow";
import { PageHeader } from "@/components/PageHeader";
import { Collapsed, Section } from "@/components/Section";
import { formatDay } from "@/lib/day";
import { isDue } from "@/lib/habit-schedule";
import { getHabits } from "@/lib/habits";
import { getDoneToday, getOpenItems } from "@/lib/items";
import { itemDay, sortItems } from "@/lib/plan";
import { requireSession } from "@/lib/session";
import { getSettings, getToday } from "@/lib/settings";

export const metadata: Metadata = { title: "Danas" };

export default async function TodayPage() {
  await requireSession();
  const [today, { dayEndsAt }] = await Promise.all([getToday(), getSettings()]);
  const [openItems, doneItems, allHabits] = await Promise.all([getOpenItems(), getDoneToday(today), getHabits(today)]);

  const dated = sortItems(openItems, dayEndsAt).map((item) => ({ item, day: itemDay(item, dayEndsAt) }));
  const past = dated.filter(({ day }) => day !== null && day < today);
  const current = dated.filter(({ day }) => day === today);
  const habits = allHabits.filter((habit) => isDue(habit, today));

  return (
    <>
      <PageHeader title="Danas" subtitle={formatDay(today)} />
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
