import { TrendingDown, TrendingUp } from "lucide-react";
import { formatValue, type Kpi } from "@/lib/visuals";
import styles from "./visuals.module.css";

/** Strelica pokazuje smer promene, a boja da li je dobra: manji trošak je pad, ali dobar. */
function Change({ text, tone }: { text: string; tone: Kpi["items"][number]["tone"] }) {
  const Icon = /^\s*\+/.test(text) ? TrendingUp : /^\s*[-−–]/.test(text) ? TrendingDown : null;
  return (
    <span className={styles.change} data-tone={tone}>
      {Icon && <Icon size={16} aria-hidden="true" />}
      {text}
    </span>
  );
}

export function Dashboard({ kpi, children }: { kpi: Kpi; children?: React.ReactNode }) {
  return (
    <figure className={styles.dashboard}>
      <figcaption className={styles.title}>{kpi.title}</figcaption>
      <dl className={styles.tiles}>
        {kpi.items.map(({ label, value, change, tone, note }, index) => (
          <div key={index}>
            <dt>{label}</dt>
            <dd>
              <strong>{typeof value === "number" ? formatValue(value) : value}</strong>
              {change && <Change text={change} tone={tone} />}
              {note && <small>{note}</small>}
            </dd>
          </div>
        ))}
      </dl>
      {children}
    </figure>
  );
}
