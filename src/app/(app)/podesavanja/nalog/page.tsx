import { LogOut, MonitorSmartphone, Moon, Tags } from "lucide-react";
import type { Metadata } from "next";
import { logout } from "@/app/prijava/actions";
import { NameAndPassword, NewItemRows, StartPageRow } from "@/components/AccountSettings";
import { PageHeader } from "@/components/PageHeader";
import settings from "@/components/settings.module.css";
import { DayEndForm } from "@/components/SettingsForms";
import { SettingsGroup, SettingsLink } from "@/components/SettingsRow";
import styles from "@/components/ui.module.css";
import { getSessions, requireSession } from "@/lib/session";
import { getAreas } from "@/lib/settings";

export const metadata: Metadata = { title: "Nalog" };

export default async function AccountPage() {
  const user = await requireSession();
  const [areas, sessions] = await Promise.all([getAreas(user), getSessions(user)]);
  const active = areas.filter((area) => !area.archived);
  return (
    <>
      <PageHeader title="Nalog" back={{ href: "/podesavanja", label: "Podešavanja" }} />
      <SettingsGroup id="sign-in-title" title="Prijava i sigurnost">
        <NameAndPassword />
        <SettingsLink
          href="/podesavanja/uredjaji"
          Icon={MonitorSmartphone}
          title="Prijavljeni uređaji"
          value={sessions.length === 1 ? "Samo ovaj" : `Ovaj i još ${sessions.length - 1}`}
        />
      </SettingsGroup>
      <SettingsGroup id="planning-title" title="Planiranje">
        <StartPageRow saved={user.startPage} />
        <div id="kraj-dana" className={settings.row}>
          <Moon size={22} aria-hidden="true" />
          <div className={settings.text}>
            <strong id="day-end-title">Kraj dana</strong>
            <span id="day-end-text">Do tada traje prethodni dan</span>
          </div>
          <DayEndForm />
        </div>
        <NewItemRows />
        <SettingsLink href="/podesavanja/oblasti" Icon={Tags} title="Oblasti" value={active.map(({ name }) => name).join(", ") || "Nema nijedne"} />
      </SettingsGroup>
      <form action={logout} className={settings.logout}>
        <button type="submit" className={`button secondary ${settings.wide} ${styles.danger}`}>
          <LogOut size={20} aria-hidden="true" />
          Odjavi se
        </button>
      </form>
    </>
  );
}
