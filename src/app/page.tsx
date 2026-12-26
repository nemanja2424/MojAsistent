import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import { START_PAGES } from "@/lib/start-page";

/** Ulaz u aplikaciju: vodi na stranu koju je nalog izabrao kao početnu. */
export default async function StartPage() {
  const { startPage } = await requireSession();
  redirect(START_PAGES.find(({ value }) => value === startPage)!.href);
}
