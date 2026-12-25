import Link from "next/link";
import { filterHref, type Scope } from "@/lib/scope";
import styles from "./plan.module.css";

const TABS = [
  { path: "/plan", label: "Lista", hint: "Sve što dolazi, po redu" },
  { path: "/plan/mesec", label: "Mesec", hint: "Kalendar za ceo mesec" },
  { path: "/plan/nedelja", label: "Pregled nedelje", hint: "Šta je završeno, a šta je ostalo" },
] as const;

export function PlanTabs({ current, scope }: { current: (typeof TABS)[number]["path"]; scope: Scope }) {
  return (
    <nav className={styles.tabs} aria-label="Prikaz plana">
      {TABS.map(({ path, label, hint }) => (
        <Link key={path} href={filterHref(path, scope)} title={hint} aria-current={path === current ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
