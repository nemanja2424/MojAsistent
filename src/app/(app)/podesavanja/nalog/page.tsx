import { LogOut, Moon, Tag } from "lucide-react";
import type { Metadata } from "next";
import { logout } from "@/app/prijava/actions";
import { PageHeader } from "@/components/PageHeader";
import settings from "@/components/settings.module.css";
import { DayEndForm } from "@/components/SettingsForms";
import { SettingsLink } from "@/components/SettingsRow";
import styles from "@/components/ui.module.css";
import { requireSession } from "@/lib/session";
import { getAreas } from "@/lib/settings";

export const metadata: Metadata = { title: "Nalog" };

export default async function AccountPage() {
  const user = await requireSession();
  const active = (await getAreas(user)).filter((area) => !area.archived);
  return (
    <>
      <PageHeader title="Nalog" subtitle={`Prijavljen nalog: ${user.name}`} back={{ href: "/podesavanja", label: "Podešavanja" }} />
      <div className={settings.group}>
        <div className={settings.row}>
          <Moon size={22} aria-hidden="true" />
          <div className={settings.text}>
            <strong id="day-end-title">Kraj dana</strong>
            <span id="day-end-text">Do tada traje prethodni dan</span>
          </div>
          <DayEndForm />
        </div>
        <SettingsLink href="/podesavanja/oblasti" Icon={Tag} title="Oblasti" value={active.map(({ name }) => name).join(", ") || "Nema nijedne"} />
      </div>
      <form action={logout} className={settings.logout}>
        <button type="submit" className={`button secondary ${settings.wide} ${styles.danger}`}>
          <LogOut size={20} aria-hidden="true" />
          Odjavi se
        </button>
      </form>
    </>
  );
}
