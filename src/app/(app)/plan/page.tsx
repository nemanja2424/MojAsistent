import type { Metadata } from "next";
import Link from "next/link";
import { BulkProvider } from "@/components/Bulk";
import { EmptyState } from "@/components/EmptyState";
import { ItemRow } from "@/components/ItemRow";
import { PageHeader } from "@/components/PageHeader";
import { PlanTabs } from "@/components/PlanTabs";
import { ScopeFilter } from "@/components/ScopeFilter";
import { Collapsed, Section } from "@/components/Section";
import { SeriesRow } from "@/components/SeriesRow";
import styles from "@/components/ui.module.css";
import { CLOSED_LIMIT, getClosedItems, getOpenItems } from "@/lib/items";
import { groupPlan, sortItems } from "@/lib/plan";
import { filterHref, inScope, readScope, scopeToPrivate } from "@/lib/scope";
import { getSeries } from "@/lib/series";
import { requireSession } from "@/lib/session";
import { getAreas, getToday } from "@/lib/settings";

export const metadata: Metadata = { title: "Plan" };

export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireSession();
  const { dayEndsAt } = user;
  const [{ oblast, prikaz }, today, areas] = await Promise.all([searchParams, getToday(user), getAreas(user)]);
  const scope = readScope(prikaz);
  const active = areas.filter((area) => !area.archived);
  const selected = active.find((area) => area.id === oblast) ?? null;
  const [allOpen, closedItems, allSeries] = await Promise.all([
    getOpenItems(user), getClosedItems(user, selected?.id ?? null, scopeToPrivate(scope)), getSeries(user),
  ]);
  const series = allSeries.filter(
    ({ areaId, isPrivate }) =>
      (!selected || areaId === selected.id) && (scope === "sve" || isPrivate === (scope === "privatno")),
  );
  const openItems = allOpen.filter(inScope(scope));

  const visible = selected ? openItems.filter((item) => item.areaId === selected.id) : openItems;
  const groups = groupPlan(visible.filter((item) => item.kind === "task"), today, dayEndsAt);
  const decisions = sortItems(visible.filter((item) => item.kind === "decision"), dayEndsAt);

  return (
    <>
      <PageHeader title="Plan" />
      <PlanTabs current="/plan" scope={scope} />
      <ScopeFilter path="/plan" scope={scope} params={{ oblast: selected?.id }} />
      <nav className={styles.chips} aria-label="Filter po oblasti">
        <Link href={filterHref("/plan", scope)} className={styles.chip} aria-current={selected ? undefined : "page"}>
          Sve
        </Link>
        {active.map((area) => (
          <Link
            key={area.id}
            href={filterHref("/plan", scope, { oblast: area.id })}
            className={styles.chip}
            aria-current={area.id === selected?.id ? "page" : undefined}
          >
            {area.name}
          </Link>
        ))}
      </nav>
      <BulkProvider items={[...groups.flatMap((group) => group.items), ...decisions]}>
        {groups.map((group) => (
          <Section
            key={group.title}
            title={group.title}
            subtitle={group.subtitle}
            selectIds={group.items.map((item) => item.id)}
          >
            {group.items.map((item) => (
              <ItemRow key={item.id} item={item} showDate={group.showDate} moreCount={group.more.get(item.id)} isSelectable />
            ))}
          </Section>
        ))}
        {decisions.length > 0 && (
          <Section title="Odluke" selectIds={decisions.map((item) => item.id)}>
            {decisions.map((item) => (
              <ItemRow key={item.id} item={item} showDate isSelectable />
            ))}
          </Section>
        )}
      </BulkProvider>
      {groups.length === 0 && decisions.length === 0 && (
        <EmptyState
          title={selected ? `${selected.name}: ništa u planu` : "Plan je prazan"}
          text="Ovde je sve posle današnjeg dana, za bilo koji datum, i otvorene odluke."
        />
      )}
      {series.length > 0 && (
        <Collapsed title={`Stalne obaveze (${series.length})`}>
          {series.map((one) => (
            <SeriesRow key={one.id} series={one} />
          ))}
        </Collapsed>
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
