import { useId } from "react";
import styles from "./ui.module.css";

export function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id}>
        {title}
        {subtitle && <span>{subtitle}</span>}
      </h2>
      <ul className={styles.list}>{children}</ul>
    </section>
  );
}

/** Zatvorena lista koja se otvara dodirom. */
export function Collapsed({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className={styles.collapsed}>
      <summary>{title}</summary>
      <ul className={styles.list}>{children}</ul>
    </details>
  );
}
