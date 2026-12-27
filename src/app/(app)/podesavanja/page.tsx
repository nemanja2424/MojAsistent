import { Bell, CircleUserRound, Users } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { RajkaIcon } from "@/components/RajkaIcon";
import settings from "@/components/settings.module.css";
import { SettingsLink } from "@/components/SettingsRow";
import { getPushTarget } from "@/lib/push";
import { requireSession } from "@/lib/session";
import { getAccounts } from "@/lib/users";

export const metadata: Metadata = { title: "Podešavanja" };

export default async function SettingsPage() {
  const user = await requireSession();
  const [accounts, target] = await Promise.all([user.isAdmin ? getAccounts() : [], getPushTarget(user)]);
  return (
    <>
      <PageHeader title="Podešavanja" />
      <nav className={settings.group} aria-label="Podešavanja">
        <SettingsLink href="/podesavanja/nalog" Icon={CircleUserRound} title="Nalog" value={`${user.name} · prijava, nove obaveze, odjava`} />
        <SettingsLink href="/podesavanja/rajka" Icon={RajkaIcon} title="Rajka" value="Odgovori, novi chat, glas i potrošnja" />
        <SettingsLink href="/podesavanja/obavestenja" Icon={Bell} title="Obaveštenja" value={target ? "Uključena na ovom uređaju" : "Isključena na ovom uređaju"} />
        {user.isAdmin && (
          <SettingsLink href="/podesavanja/nalozi" Icon={Users} title="Upravljaj nalozima" value={accounts.map(({ name }) => name).join(", ")} />
        )}
      </nav>
    </>
  );
}
