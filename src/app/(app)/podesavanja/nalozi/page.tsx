import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Accounts } from "@/components/Accounts";
import { PageHeader } from "@/components/PageHeader";
import settings from "@/components/settings.module.css";
import { requireSession } from "@/lib/session";
import { getAccounts } from "@/lib/users";

export const metadata: Metadata = { title: "Upravljaj nalozima" };

export default async function AccountsPage() {
  const user = await requireSession();
  if (!user.isAdmin) redirect("/podesavanja");
  return (
    <>
      <PageHeader title="Upravljaj nalozima" subtitle="Vidiš ih samo ti" back={{ href: "/podesavanja", label: "Podešavanja" }} />
      <p className={settings.note}>Drugi nalog vidi samo ono što nije označeno kao privatno.</p>
      <Accounts accounts={await getAccounts()} />
    </>
  );
}
