import { AppProvider } from "@/components/AppProvider";
import { Navigation } from "@/components/Navigation";
import { QuickAdd } from "@/components/QuickAdd";
import styles from "@/components/shell.module.css";
import { getDocsName } from "@/lib/asi-docs";
import { getOpenItems, getSuggestions } from "@/lib/items";
import { requireSession } from "@/lib/session";
import { getAreas, getTimezone, getToday } from "@/lib/settings";
import { getOthers } from "@/lib/users";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireSession();
  const [timezone, today, areas, openItems, suggestions, others, docsName] = await Promise.all([
    getTimezone(), getToday(user), getAreas(user), getOpenItems(user), getSuggestions(user), getOthers(user), getDocsName(user),
  ]);
  return (
    <AppProvider
      today={today}
      areas={areas}
      dayEndsAt={user.dayEndsAt}
      timezone={timezone}
      user={{ id: user.id, name: user.name }}
      newItems={{ isPrivate: user.newItemsPrivate, areaId: user.defaultAreaId }}
      others={others}
    >
      <div className={styles.shell}>
        <Navigation hasDocs={docsName !== null} />
        <main className={styles.content}>{children}</main>
        <QuickAdd openItems={openItems} suggestions={suggestions} />
      </div>
    </AppProvider>
  );
}
