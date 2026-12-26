import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { ShowOption } from "./ShowOption";
import styles from "./shell.module.css";

/** `back` je strana iznad ove. */
export function PageHeader({ title, subtitle, back }: { title: string; subtitle?: string; back?: { href: string; label: string } }) {
  return (
    <header className={styles.header}>
      {back && (
        <Link href={back.href} className={styles.back}>
          <ChevronLeft size={20} aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
      <ShowOption />
    </header>
  );
}
