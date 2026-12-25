import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import styles from "./plan.module.css";

/** Strelice levo i desno od naziva meseca ili nedelje. Bez adrese strelica se ne vidi. */
export function PeriodNav({
  title,
  previous,
  next,
}: {
  title: string;
  previous: { href: string; label: string } | null;
  next: { href: string; label: string } | null;
}) {
  return (
    <div className={styles.period}>
      {previous ? (
        <Link href={previous.href} aria-label={previous.label} title={previous.label} replace scroll={false}>
          <ChevronLeft size={24} aria-hidden="true" />
        </Link>
      ) : (
        <span />
      )}
      <h2>{title}</h2>
      {next ? (
        <Link href={next.href} aria-label={next.label} title={next.label} replace scroll={false}>
          <ChevronRight size={24} aria-hidden="true" />
        </Link>
      ) : (
        <span />
      )}
    </div>
  );
}
