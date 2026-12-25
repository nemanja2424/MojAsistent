"use client";

import { Newspaper, X } from "lucide-react";
import Link from "next/link";
import { startTransition, useEffect, useOptimistic } from "react";
import { markReportSeen } from "@/actions/settings";
import { useAction, useApp } from "./AppProvider";
import styles from "./ui.module.css";

/** Malo obaveštenje na vrhu ekrana Danas, na početku novog dana. */
export function ReportReminder({ summary }: { summary: string }) {
  const { pending, run } = useAction();
  const [isHidden, hide] = useOptimistic(false, () => true);
  if (isHidden) return null;
  return (
    <aside className={styles.reminder} aria-label="Jučerašnji izveštaj">
      <Newspaper size={22} aria-hidden="true" />
      <p>
        <strong>Jučerašnji izveštaj</strong>
        <span>{summary}</span>
      </p>
      <Link href="/juce" className={styles.chip}>
        Pogledaj
      </Link>
      <button
        type="button"
        className={styles.iconButton}
        aria-label="Skloni obaveštenje"
        title="Skloni. Izveštaj ostaje u meniju Još."
        disabled={pending}
        onClick={() => run(markReportSeen, { optimistic: () => hide(undefined) })}
      >
        <X size={20} aria-hidden="true" />
      </button>
    </aside>
  );
}

/** Kad se izveštaj otvori, obaveštenje se danas više ne prikazuje. */
export function MarkReportSeen() {
  const { today } = useApp();
  useEffect(() => {
    startTransition(async () => {
      // Bez veze obaveštenje samo ostaje, pa greška ne mora da se prikaže.
      await markReportSeen().catch(() => {});
    });
  }, [today]);
  return null;
}
