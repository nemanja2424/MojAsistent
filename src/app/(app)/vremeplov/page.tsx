import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { HabitCheck } from "@/components/HabitCheck";
import { ItemRow } from "@/components/ItemRow";
import { PageHeader } from "@/components/PageHeader";
import { Section } from "@/components/Section";
import ui from "@/components/ui.module.css";
import { addDays, formatDay, PAST_DAYS, weekday } from "@/lib/day";
import { isPlanned } from "@/lib/habit-schedule";
import { getHabits } from "@/lib/habits";
import { getDone, getItemsBetween } from "@/lib/items";
import { itemDay, sortItems } from "@/lib/plan";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";

export const metadata: Metadata = { title: "Vremeplov" };

const SHORT_DAYS = ["Pon", "Uto", "Sre", "Čet", "Pet", "Sub", "Ned"];

/** Prethodnih sedam dana: šta je bilo, i naknadno obeležavanje onoga što je zaboravljeno. */
export default async function PastPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireSession();
  const { dayEndsAt } = user;
  const [{ dan }, today] = await Promise.all([searchParams, getToday(user)]);
  const days = Array.from({ length: PAST_DAYS }, (_, index) => addDays(today, index - PAST_DAYS));
  const yesterday = days[PAST_DAYS - 1];
  const day = days.find((other) => other === dan) ?? yesterday;
  const [planned, doneThatDay, allHabits] = await Promise.all([
    getItemsBetween(user, days[0], today), getDone(user, day, addDays(day, 1)), getHabits(user, today),
  ]);

  const openOn = (other: string) =>
    planned.filter((item) => item.status === "open" && itemDay(item, dayEndsAt) === other);
  const open = sortItems(openOn(day), dayEndsAt);
  // I ono što je bilo za taj dan, a obeleženo je kasnije.
  const doneIds = new Set(doneThatDay.map((item) => item.id));
  const doneLater = planned.filter(
    (item) => item.status === "done" && itemDay(item, dayEndsAt) === day && !doneIds.has(item.id),
  );
  const done = [...doneThatDay, ...sortItems(doneLater, dayEndsAt)];
  const habits = allHabits.filter((habit) => isPlanned(habit, day));
  const name = day === yesterday ? "Juče" : day === addDays(today, -2) ? "Prekjuče" : null;

  return (
    <>
      <PageHeader title="Vremeplov" subtitle={name ? `${name}, ${formatDay(day, today)}` : formatDay(day, today)} />
      <nav className={ui.dayStrip} aria-label="Izaberi dan">
        {days.map((other) => {
          const count = openOn(other).length;
          const label = `${formatDay(other, today)}${count > 0 ? `, nije obeleženo: ${count}` : ""}`;
          return (
            <Link
              key={other}
              href={other === yesterday ? "/vremeplov" : `/vremeplov?dan=${other}`}
              aria-current={other === day ? "page" : undefined}
              aria-label={label}
              title={label}
              replace
              scroll={false}
            >
              <span>{other === yesterday ? "Juče" : SHORT_DAYS[weekday(other) - 1]}</span>
              <strong>{Number(other.slice(8))}</strong>
              <small>{count > 0 ? count : ""}</small>
            </Link>
          );
        })}
      </nav>
      {open.length > 0 && (
        <Section title="Nije obeleženo">
          {open.map((item) => (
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
      {done.length > 0 && (
        <Section title="Završeno" subtitle={String(done.length)}>
          {done.map((item) => (
            <ItemRow key={item.id} item={item} doneOn={day} />
          ))}
        </Section>
      )}
      {open.length === 0 && done.length === 0 && (
        <EmptyState title="Bez obaveza" text="Za ovaj dan nije bilo ničega u planu i ništa nije završeno." />
      )}
    </>
  );
}
