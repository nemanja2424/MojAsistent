import type { Metadata } from "next";
import { EmptyState } from "@/components/EmptyState";
import { ItemRow } from "@/components/ItemRow";
import { PageHeader } from "@/components/PageHeader";
import styles from "@/components/search.module.css";
import { SearchForm } from "@/components/SearchForm";
import { Section } from "@/components/Section";
import { SEARCH_LIMIT, searchItems } from "@/lib/items";
import { countFilters, readFilters } from "@/lib/search";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
import { getPeople } from "@/lib/users";
import { MAX_SEARCH } from "@/lib/validation";

export const metadata: Metadata = { title: "Pretraga" };

const MIN_LENGTH = 2;

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireSession();
  const [params, today, people] = await Promise.all([searchParams, getToday(user), getPeople()]);
  const { q } = params;
  const filters = readFilters(params);
  const isFiltered = countFilters(filters) > 0;
  const query = typeof q === "string" ? q.trim().slice(0, MAX_SEARCH) : "";
  const canSearch = query.length >= MIN_LENGTH || isFiltered;
  const found = canSearch ? await searchItems(user, query, filters, today) : [];
  const open = found.filter((item) => item.status === "open");
  const closed = found.filter((item) => item.status !== "open");

  return (
    <>
      <PageHeader title="Pretraga" />
      <SearchForm query={query} filters={filters} people={people} />
      <div role="status">
        {!canSearch && (
          <EmptyState title="Upiši reč ili izaberi filter" text="Traži se po nazivu, belešci i oblasti, i među završenim stavkama." />
        )}
        {canSearch && found.length === 0 && (
          <EmptyState title="Nema rezultata" text={isFiltered ? "Skloni neki filter ili probaj sa kraćom rečju." : "Probaj sa kraćom rečju. Kvačice i velika slova nisu važni."} />
        )}
        {found.length > 0 && (
          <p className={styles.count}>
            {found.length === SEARCH_LIMIT
              ? `Prikazano je prvih ${SEARCH_LIMIT}. Dodaj reč ili filter da suziš pretragu.`
              : `Pronađeno: ${found.length}`}
          </p>
        )}
      </div>
      {open.length > 0 && (
        <Section title="Otvoreno">
          {open.map((item) => (
            <ItemRow key={item.id} item={item} showDate showKind moreCount={item.more || undefined} />
          ))}
        </Section>
      )}
      {closed.length > 0 && (
        <Section title="Zatvoreno">
          {closed.map((item) => (
            <ItemRow key={item.id} item={item} showDate showKind />
          ))}
        </Section>
      )}
    </>
  );
}
