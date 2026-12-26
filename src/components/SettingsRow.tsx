import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { AppIcon } from "./RajkaIcon";
import styles from "./settings.module.css";
import ui from "./ui.module.css";

/** Red koji vodi na svoju stranu: ime, trenutno stanje i strelica. */
export function SettingsLink({ href, Icon, title, value }: { href: string; Icon: AppIcon; title: string; value: string }) {
  return (
    <Link href={href} className={styles.row}>
      <Icon size={22} aria-hidden="true" />
      <span className={styles.text}>
        <strong>{title}</strong>
        <span>{value}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" />
    </Link>
  );
}

/** Isti red, ali otvara prozor na ovoj strani. */
export function SettingsButton({ title, value, onClick }: { title: string; value: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.row} aria-haspopup="dialog" onClick={onClick}>
      <span className={styles.text}>
        <strong>{title}</strong>
        <span>{value}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" />
    </button>
  );
}

/** Prekidač sa imenom i kratkim objašnjenjem. Dodir bilo gde u redu ga menja. */
export function SettingsSwitch({ title, value, isOn, onChange }: { title: string; value: string; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <label className={`${styles.row} ${ui.toggle}`}>
      <span className={styles.text}>
        <strong>{title}</strong>
        <span>{value}</span>
      </span>
      <input type="checkbox" role="switch" checked={isOn} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

/** Naslov i redovi koji idu zajedno. */
export function SettingsGroup({ id, title, note, children }: { id: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {note && <p>{note}</p>}
      <div className={styles.group}>{children}</div>
    </section>
  );
}
