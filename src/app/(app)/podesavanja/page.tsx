import type { Metadata } from "next";
import { logout } from "@/app/prijava/actions";
import { Accounts } from "@/components/Accounts";
import { PageHeader } from "@/components/PageHeader";
import { Collapsed } from "@/components/Section";
import { AddArea, AreaRow, DayEndForm } from "@/components/SettingsForms";
import styles from "@/components/ui.module.css";
import { VoiceUsage } from "@/components/VoiceUsage";
import { canManageVoice, getVoiceUsage } from "@/lib/google-voice";
import { requireSession } from "@/lib/session";
import { getAreas } from "@/lib/settings";
import { getAccounts } from "@/lib/users";

export const metadata: Metadata = { title: "Podešavanja" };

export default async function SettingsPage() {
  const user = await requireSession();
  const [areas, accounts, voiceUsage] = await Promise.all([
    getAreas(user), user.isAdmin ? getAccounts() : [], getVoiceUsage(),
  ]);
  const active = areas.filter((area) => !area.archived);
  const archived = areas.filter((area) => area.archived);

  return (
    <>
      <PageHeader title="Podešavanja" subtitle={`Prijavljen nalog: ${user.name}`} />
      {user.isAdmin && (
        <section className={styles.section} aria-labelledby="accounts-title">
          <h2 id="accounts-title">Nalozi</h2>
          <p className={styles.muted}>Drugi nalog vidi samo ono što nije označeno kao privatno.</p>
          <Accounts accounts={accounts} />
        </section>
      )}
      <section className={styles.section} aria-labelledby="day-end-title">
        <h2 id="day-end-title">Kraj dana</h2>
        <p className={styles.muted}>Sve do ovog vremena računa se u prethodni dan.</p>
        <DayEndForm />
      </section>
      <section className={styles.section} aria-labelledby="areas-title">
        <h2 id="areas-title">Oblasti</h2>
        <p className={styles.muted}>Nova stavka u privatnoj oblasti je privatna, dok ne izabereš drugačije.</p>
        <ul className={styles.list}>
          {active.map((area) => (
            <AreaRow key={area.id} area={area} />
          ))}
        </ul>
        <AddArea />
        {archived.length > 0 && (
          <Collapsed title={`Arhivirane oblasti (${archived.length})`}>
            {archived.map((area) => (
              <AreaRow key={area.id} area={area} />
            ))}
          </Collapsed>
        )}
      </section>
      {voiceUsage && <VoiceUsage {...voiceUsage} canManage={canManageVoice(user)} />}
      <form action={logout} className={styles.section}>
        <button type="submit" className={`button secondary ${styles.danger} ${styles.dangerOutline}`}>
          Odjavi se
        </button>
      </form>
    </>
  );
}
