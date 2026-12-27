import type { Metadata } from "next";
import { Notifications } from "@/components/Notifications";
import { PageHeader } from "@/components/PageHeader";
import settings from "@/components/settings.module.css";
import { hasFirebase } from "@/lib/firebase";
import { getOtherPushDevices, getPushKey, getPushTarget } from "@/lib/push";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Obaveštenja" };

export default async function NotificationsPage() {
  const user = await requireSession();
  const [target, others] = await Promise.all([getPushTarget(user), getOtherPushDevices(user)]);
  return (
    <>
      <PageHeader title="Obaveštenja" back={{ href: "/podesavanja", label: "Podešavanja" }} />
      <Notifications publicKey={getPushKey()} hasFirebase={hasFirebase()} saved={target?.endpoint ?? null} />
      {others.length > 0 && <p className={settings.note}>Uključena su i ovde: {others.join("; ")}.</p>}
      <p className={settings.note}>Svaki uređaj se uključuje posebno. Posle odjave ili promene lozinke uključi ih ponovo.</p>
    </>
  );
}
