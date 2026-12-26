import { BackLink } from "./BackLink";
import { ShowOption } from "./ShowOption";
import styles from "./shell.module.css";

/** `back` je strana iznad ove. */
export function PageHeader({ title, subtitle, back }: { title: string; subtitle?: string; back?: { href: string; label: string } }) {
  return (
    <header className={styles.header}>
      {back && <BackLink {...back} />}
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
      <ShowOption />
    </header>
  );
}
