"use client";

import { CalendarDays, Repeat, Search, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./shell.module.css";

const LINKS = [
  { href: "/", label: "Danas", hint: "Današnje obaveze i navike", Icon: Sun },
  { href: "/plan", label: "Plan", hint: "Sve što dolazi i otvorene odluke", Icon: CalendarDays },
  { href: "/navike", label: "Navike", hint: "Navike, ova nedelja i istorija", Icon: Repeat },
];

export function Navigation() {
  const pathname = usePathname();
  const current = (href: string) =>
    pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)) ? "page" : undefined;

  return (
    <>
      <nav className={styles.nav} aria-label="Glavna navigacija">
        {LINKS.map(({ href, label, hint, Icon }) => (
          <Link key={href} href={href} className={styles.link} title={hint} aria-current={current(href)}>
            <Icon size={24} aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
      <div className={styles.tools}>
        <Link
          href="/pretraga"
          aria-label="Pretraga"
          title="Pretraži sve obaveze, odluke i beleške"
          aria-current={current("/pretraga")}
        >
          <Search size={24} aria-hidden="true" />
        </Link>
        <Link
          href="/podesavanja"
          aria-label="Podešavanja"
          title="Podešavanja: kraj dana, oblasti, odjava"
          aria-current={current("/podesavanja")}
        >
          <Settings size={24} aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}
