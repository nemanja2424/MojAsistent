import Link from "next/link";
import { filterHref, type Scope } from "@/lib/scope";
import styles from "./ui.module.css";

const OPTIONS: { scope: Scope; label: string; hint: string }[] = [
  { scope: "sve", label: "Sve", hint: "Zajedničko i tvoje privatno" },
  { scope: "zajednicko", label: "Zajedničko", hint: "Ono što vide svi nalozi" },
  { scope: "privatno", label: "Privatno", hint: "Ono što vidiš samo ti" },
];

export function ScopeFilter({ path, scope, areaId = null }: { path: string; scope: Scope; areaId?: string | null }) {
  return (
    <nav className={styles.scope} aria-label="Šta se prikazuje">
      {OPTIONS.map((option) => (
        <Link
          key={option.scope}
          href={filterHref(path, option.scope, areaId)}
          title={option.hint}
          aria-current={option.scope === scope ? "page" : undefined}
          replace
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}
