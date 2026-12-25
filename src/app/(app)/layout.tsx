import { AppProvider } from "@/components/AppProvider";
import { Navigation } from "@/components/Navigation";
import { QuickAdd } from "@/components/QuickAdd";
import styles from "@/components/shell.module.css";
import { getOpenItems, getSuggestions } from "@/lib/items";
import { requireSession } from "@/lib/session";
import { getAreas, getSettings, getToday } from "@/lib/settings";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const [settings, today, areas, openItems, suggestions] = await Promise.all([
    getSettings(), getToday(), getAreas(), getOpenItems(), getSuggestions(),
  ]);
  return (
    <AppProvider today={today} areas={areas} dayEndsAt={settings.dayEndsAt} timezone={settings.timezone}>
      <div className={styles.shell}>
        <Navigation />
        <main className={styles.content}>{children}</main>
        <QuickAdd openItems={openItems} suggestions={suggestions} />
      </div>
    </AppProvider>
  );
}
