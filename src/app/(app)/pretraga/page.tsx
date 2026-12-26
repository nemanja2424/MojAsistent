import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { SearchView } from "@/components/SearchView";
import { searchApp } from "@/lib/find";
import { SEARCH_LIMIT } from "@/lib/items";
import { MIN_QUERY, readFilters, readWhere } from "@/lib/search";
import { requireSession } from "@/lib/session";
import { getToday } from "@/lib/settings";
import { getPeople } from "@/lib/users";
import { MAX_SEARCH } from "@/lib/validation";

export const metadata: Metadata = { title: "Pretraga" };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireSession();
  const [params, today, people] = await Promise.all([searchParams, getToday(user), getPeople()]);
  const { q, gde } = params;
  const filters = readFilters(params);
  const where = readWhere(gde, filters);
  const query = typeof q === "string" ? q.trim().slice(0, MAX_SEARCH) : "";
  const wanted = query.length >= MIN_QUERY ? query : "";
  // Izabran deo aplikacije se vidi i bez upisane reči.
  const found = wanted || where ? await searchApp(user, wanted, where, filters, today) : null;

  return (
    <>
      <PageHeader title="Pretraga" />
      <SearchView query={query} where={where} filters={filters} found={found} limit={SEARCH_LIMIT} people={people} />
    </>
  );
}
