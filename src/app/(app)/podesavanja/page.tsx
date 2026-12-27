import { Bell, CircleUserRound, Users } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PageHeader } from "@/components/PageHeader";
import { RajkaIcon } from "@/components/RajkaIcon";
import settings from "@/components/settings.module.css";
import { SettingsLink } from "@/components/SettingsRow";
import { ThemeRow } from "@/components/ThemeRow";
import { getPushTarget } from "@/lib/push";
import { requireSession } from "@/lib/session";
import { readTheme, THEME_COOKIE } from "@/lib/theme";
import { getAccounts } from "@/lib/users";

export const metadata: Metadata = { title: "Podešavanja" };

export default async function SettingsPage() {
  const user = await requireSession();
  const [accounts, target, cookieStore] = await Promise.all([user.isAdmin ? getAccounts() : [], getPushTarget(user), cookies()]);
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
      <div className={settings.group}>
        <ThemeRow saved={readTheme(cookieStore.get(THEME_COOKIE)?.value)} />
      </div>
    </>
  );
}
