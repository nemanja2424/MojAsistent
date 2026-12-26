import type { Metadata } from "next";
import { Devices } from "@/components/AccountSettings";
import { PageHeader } from "@/components/PageHeader";
import settings from "@/components/settings.module.css";
import { formatShortDay, localNow } from "@/lib/day";
import { getSessions, requireSession } from "@/lib/session";
import { getTimezone } from "@/lib/settings";

export const metadata: Metadata = { title: "Prijavljeni uređaji" };

export default async function DevicesPage() {
  const user = await requireSession();
  const [sessions, timezone] = await Promise.all([getSessions(user), getTimezone()]);
  const today = localNow(new Date(), timezone).date;
  const devices = sessions.map(({ id, device, lastUsedAt }) => {
    const { date, time } = localNow(lastUsedAt, timezone);
    return { id, name: device ?? "Nepoznat uređaj", used: `Poslednji put: ${formatShortDay(date, today)} u ${time}`, isCurrent: id === user.sessionId };
  });
  return (
    <>
      <PageHeader title="Prijavljeni uređaji" back={{ href: "/podesavanja/nalog", label: "Nalog" }} />
      <p className={settings.note}>Ako neki ne prepoznaješ, odjavi ga i promeni lozinku.</p>
      <Devices devices={devices} />
    </>
  );
}
