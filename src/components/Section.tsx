import { useId } from "react";
import { SelectAll } from "./Bulk";
import styles from "./ui.module.css";

export function Section({
  title,
  subtitle,
  selectIds,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Stavke koje dugme „Izaberi sve“ označava dok traje izbor. */
  selectIds?: string[];
  /** Dugme desno od naslova. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className={styles.section} aria-labelledby={id}>
      <div className={styles.sectionHeader}>
        <h2 id={id}>
          {title}
          {subtitle && <span>{subtitle}</span>}
        </h2>
        {selectIds && <SelectAll ids={selectIds} label={title} />}
        {action}
      </div>
      <ul className={styles.list}>{children}</ul>
    </section>
  );
}

/** Zatvorena lista koja se otvara dodirom. */
export function Collapsed({ id, title, children }: { /** Za link pravo na listu, koji je i otvori. */ id?: string; title: string; children: React.ReactNode }) {
  return (
    <details id={id} className={styles.collapsed}>
      <summary>{title}</summary>
      <ul className={styles.list}>{children}</ul>
    </details>
  );
}
