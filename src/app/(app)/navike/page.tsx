import type { Metadata } from "next";
import { AddHabit } from "@/components/AddHabit";
import { ArchivedHabit } from "@/components/ArchivedHabit";
import { EmptyState } from "@/components/EmptyState";
import { HabitCard } from "@/components/HabitCard";
import styles from "@/components/habits.module.css";
import { PageHeader } from "@/components/PageHeader";
import { Collapsed } from "@/components/Section";
import { getArchivedHabits, getHabits } from "@/lib/habits";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";

export const metadata: Metadata = { title: "Navike" };

const STARTERS = ["Trening", "Čitanje", "Sređivanje kuće"];

export default async function HabitsPage() {
  const user = await requireSession();
  const [habits, archived] = await Promise.all([getHabits(user, await getToday(user)), getArchivedHabits(user)]);
  const names = new Set([...habits, ...archived].map((habit) => habit.name.toLowerCase()));

  return (
    <>
      <PageHeader title="Navike" />
      {habits.length === 0 ? (
        <EmptyState title="Još nema navika" text="Izaberi predlog ili dodaj svoju dugmetom +. Učestalost biraš u sledećem koraku." />
      ) : (
        <ul className={styles.cards}>
          {habits.map((habit) => (
            <HabitCard key={habit.id} habit={habit} />
          ))}
        </ul>
      )}
      <AddHabit suggestions={STARTERS.filter((name) => !names.has(name.toLowerCase()))} />
      {archived.length > 0 && (
        <Collapsed id="arhivirane-navike" title={`Arhivirane navike (${archived.length})`}>
          {archived.map((habit) => (
            <ArchivedHabit key={habit.id} {...habit} />
          ))}
        </Collapsed>
      )}
    </>
  );
}
