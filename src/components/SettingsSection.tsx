import { ChevronDown } from "lucide-react";
import type { AppIcon } from "./RajkaIcon";
import styles from "./settings.module.css";

/** Red u podešavanjima: ime i trenutno stanje, a ostalo se otvara dodirom. */
export function SettingsSection({
  Icon,
  title,
  value,
  children,
}: {
  Icon: AppIcon;
  title: string;
  value: string;
  children: React.ReactNode;
}) {
  return (
    <details>
      <summary className={styles.row}>
        <Icon size={22} aria-hidden="true" />
        <div className={styles.text}>
          <h2>{title}</h2>
          <p>{value}</p>
        </div>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
