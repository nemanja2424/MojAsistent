import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { Collapsed } from "@/components/Section";
import settings from "@/components/settings.module.css";
import { AddArea, ArchivedAreaRow, AreaRow } from "@/components/SettingsForms";
import styles from "@/components/ui.module.css";
import { requireSession } from "@/lib/session";
import { getAreas } from "@/lib/settings";

export const metadata: Metadata = { title: "Oblasti" };

export default async function AreasPage() {
  const areas = await getAreas(await requireSession());
  const active = areas.filter((area) => !area.archived);
  const archived = areas.filter((area) => area.archived);
  return (
    <>
      <PageHeader title="Oblasti" subtitle="Za grupisanje obaveza i navika" back={{ href: "/podesavanja/nalog", label: "Nalog" }} />
      <p className={settings.note}>
        Privatnu oblast vidiš samo ti, a zajedničku svi nalozi. Obaveza ima svoju privatnost, pa u zajedničkoj oblasti može da bude i privatna.
      </p>
      {active.length > 0 && (
        <ul className={styles.list}>
          {active.map((area) => (
            <AreaRow key={area.id} area={area} />
          ))}
        </ul>
      )}
      <div className={settings.add}>
        <AddArea />
      </div>
      {archived.length > 0 && (
        <Collapsed title={`Arhivirane oblasti (${archived.length})`}>
          {archived.map((area) => (
            <ArchivedAreaRow key={area.id} area={area} />
          ))}
        </Collapsed>
      )}
    </>
  );
}
