import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Fragment } from "react";
import { AreaSelect } from "@/components/AreaSelect";
import { BulkProvider } from "@/components/Bulk";
import { EmptyState } from "@/components/EmptyState";
import { FoldSection } from "@/components/FoldSection";
import { ItemRow } from "@/components/ItemRow";
import { MoreItems } from "@/components/MoreItems";
import { PageHeader } from "@/components/PageHeader";
import { PlanTabs } from "@/components/PlanTabs";
import { ScopeFilter } from "@/components/ScopeFilter";
import { Collapsed } from "@/components/Section";
import { SeriesRow } from "@/components/SeriesRow";
import { FOLDED_COOKIE, readFolded } from "@/lib/folded";
import { CLOSED_LIMIT, getClosedItems, getOpenItems } from "@/lib/items";
import { collapseSame, groupPlan, sortItems, type PlanGroup } from "@/lib/plan";
import { inScope, readScope, scopeToPrivate } from "@/lib/scope";
import { getSeries } from "@/lib/series";
import { requireSession } from "@/lib/session";
import { getAreas, getToday } from "@/lib/settings";
import type { Item } from "@/lib/types";

export const metadata: Metadata = { title: "Plan" };

const itemsOf = (group: Pick<PlanGroup, "items" | "more">) => group.items.flatMap((item) => [item, ...(group.more.get(item.id) ?? [])]);

/** Od stalne obaveze se sa „Izaberi sve“ označava samo prvi termin u listi. */
function selectable(items: Item[]): string[] {
  const seen = new Set<string>();
  return items
    .filter(({ series }) => !series || (!seen.has(series.id) && seen.add(series.id)))
    .map((item) => item.id);
}

function Rows({ items, more, showDate }: Pick<PlanGroup, "items" | "more" | "showDate">) {
  return items.map((item) => (
    <Fragment key={item.id}>
      <ItemRow item={item} showDate={showDate} isSelectable />
      {more.has(item.id) && <MoreItems items={more.get(item.id)!} />}
    </Fragment>
  ));
}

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
  const decisions = collapseSame(sortItems(visible.filter((item) => item.kind === "decision"), dayEndsAt));

  const folded = readFolded((await cookies()).get(FOLDED_COOKIE)?.value);
  const all = [...groups.flatMap(itemsOf), ...itemsOf(decisions)];

  return (
    <>
      <PageHeader title="Plan" />
      <PlanTabs current="/plan" scope={scope} />
      <ScopeFilter path="/plan" scope={scope} params={{ oblast: selected?.id }} />
      <BulkProvider
        items={all}
        selectIds={selectable(all)}
        filter={<AreaSelect areas={active} selectedId={selected?.id ?? null} scope={scope} />}
      >
        {groups.map((group) => (
          <FoldSection
            key={group.key}
            name={group.key}
            title={group.title}
            subtitle={group.subtitle}
            count={itemsOf(group).length}
            selectIds={selectable(itemsOf(group))}
            isFolded={folded.includes(group.key)}
          >
            <Rows items={group.items} more={group.more} showDate={group.showDate} />
          </FoldSection>
        ))}
        {decisions.items.length > 0 && (
          <FoldSection
            name="decisions"
            title="Odluke"
            count={itemsOf(decisions).length}
            selectIds={selectable(itemsOf(decisions))}
            isFolded={folded.includes("decisions")}
          >
            <Rows {...decisions} showDate />
          </FoldSection>
        )}
      </BulkProvider>
      {groups.length === 0 && decisions.items.length === 0 && (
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
            <ItemRow key={item.id} item={item} showDate />
          ))}
        </Collapsed>
      )}
    </>
  );
}
