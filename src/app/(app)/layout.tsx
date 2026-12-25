import { AppProvider } from "@/components/AppProvider";
import { Navigation } from "@/components/Navigation";
import { QuickAdd } from "@/components/QuickAdd";
import styles from "@/components/shell.module.css";
import { requireSession } from "@/lib/session";
import { getAreas, getSettings, getToday } from "@/lib/settings";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const [settings, today, areas] = await Promise.all([getSettings(), getToday(), getAreas()]);
  return (
    <AppProvider today={today} areas={areas} dayEndsAt={settings.dayEndsAt} timezone={settings.timezone}>
      <div className={styles.shell}>
        <Navigation />
        <main className={styles.content}>{children}</main>
        <QuickAdd />
      </div>
    </AppProvider>
  );
}
