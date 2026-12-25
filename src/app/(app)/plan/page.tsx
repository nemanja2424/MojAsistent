import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { ItemRow } from "@/components/ItemRow";
import { PageHeader } from "@/components/PageHeader";
import { Collapsed, Section } from "@/components/Section";
import styles from "@/components/ui.module.css";
import { CLOSED_LIMIT, getClosedItems, getOpenItems } from "@/lib/items";
import { groupPlan, sortItems } from "@/lib/plan";
import { requireSession } from "@/lib/session";
import { getAreas, getSettings, getToday } from "@/lib/settings";

export const metadata: Metadata = { title: "Plan" };

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireSession();
  const [{ oblast }, today, { dayEndsAt }, areas] = await Promise.all([
    searchParams, getToday(), getSettings(), getAreas(),
  ]);
  const active = areas.filter((area) => !area.archived);
  const selected = active.find((area) => area.id === oblast) ?? null;
  const [openItems, closedItems] = await Promise.all([getOpenItems(), getClosedItems(selected?.id ?? null)]);

  const visible = selected ? openItems.filter((item) => item.areaId === selected.id) : openItems;
  const groups = groupPlan(visible.filter((item) => item.kind === "task"), today, dayEndsAt);
  const decisions = sortItems(visible.filter((item) => item.kind === "decision"), dayEndsAt);

  return (
    <>
      <PageHeader title="Plan" />
      <nav className={styles.chips} aria-label="Filter po oblasti">
        <Link href="/plan" className={styles.chip} aria-current={selected ? undefined : "page"}>
          Sve
        </Link>
        {active.map((area) => (
          <Link
            key={area.id}
            href={`/plan?oblast=${area.id}`}
            className={styles.chip}
            aria-current={area.id === selected?.id ? "page" : undefined}
          >
            {area.name}
          </Link>
        ))}
      </nav>
      {groups.map((group) => (
        <Section key={group.title} title={group.title} subtitle={group.subtitle}>
          {group.items.map((item) => (
            <ItemRow key={item.id} item={item} showDate={group.showDate} />
          ))}
        </Section>
      ))}
      {decisions.length > 0 && (
        <Section title="Odluke">
          {decisions.map((item) => (
            <ItemRow key={item.id} item={item} showDate />
          ))}
        </Section>
      )}
      {groups.length === 0 && decisions.length === 0 && (
        <EmptyState
          title={selected ? `${selected.name}: ništa u planu` : "Plan je prazan"}
          text="Ovde je sve posle današnjeg dana, za bilo koji datum, i otvorene odluke."
        />
      )}
      {closedItems.length > 0 && (
        <Collapsed title={closedItems.length === CLOSED_LIMIT ? `Poslednjih ${CLOSED_LIMIT} zatvorenih` : "Zatvoreno"}>
          {closedItems.map((item) => (
            <ItemRow key={item.id} item={item} showDate showKind />
          ))}
        </Collapsed>
      )}
    </>
  );
}
