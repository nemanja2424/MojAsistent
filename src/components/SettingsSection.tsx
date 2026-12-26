import { ChevronDown } from "lucide-react";
import type { AppIcon } from "./RajkaIcon";
import styles from "./settings.module.css";

/** Red u podešavanjima: ime i trenutno stanje, a ostalo se otvara dodirom. */
export function SettingsSection({
  id,
  Icon,
  title,
  value,
  level = 2,
  children,
}: {
  /** Za link pravo na ovaj red, koji ga i otvori. */
  id?: string;
  Icon: AppIcon;
  title: string;
  value: string;
  /** Nivo naslova: 3 kad je red u grupi koja ima svoj naslov. */
  level?: 2 | 3;
  children: React.ReactNode;
}) {
  const Title = level === 2 ? "h2" : "h3";
  return (
    <details id={id}>
      <summary className={styles.row}>
        <Icon size={22} aria-hidden="true" />
        <div className={styles.text}>
          <Title>{title}</Title>
          <p>{value}</p>
        </div>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
