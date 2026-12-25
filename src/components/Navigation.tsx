"use client";

import { CalendarDays, Repeat, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./shell.module.css";

const LINKS = [
  { href: "/", label: "Danas", Icon: Sun },
  { href: "/plan", label: "Plan", Icon: CalendarDays },
  { href: "/navike", label: "Navike", Icon: Repeat },
];

export function Navigation() {
  const pathname = usePathname();
  const current = (href: string) => (pathname === href ? "page" : undefined);

  return (
    <>
      <nav className={styles.nav} aria-label="Glavna navigacija">
        {LINKS.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className={styles.link} aria-current={current(href)}>
            <Icon size={24} aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
      <Link
        href="/podesavanja"
        className={styles.settings}
        aria-label="Podešavanja"
        aria-current={current("/podesavanja")}
      >
        <Settings size={24} aria-hidden="true" />
      </Link>
    </>
  );
}
