import { formatCount } from "@/lib/format";
import styles from "./read-aloud.module.css";

/** Potrošnja u podešavanjima. `stop` crta crtu na mestu gde se staje, ako je to pre kraja trake. */
export function Meter({ title, value, max, unit, stop }: { title: string; value: number; max: number; unit: string; stop?: number }) {
  const percent = Math.min(100, Math.floor((value / max) * 100));
  return (
    <>
      <h3>{title}</h3>
      <p>
        <strong>{formatCount(value)}</strong> od {formatCount(max)} {unit}
        <span>{percent}%</span>
      </p>
      <div className={styles.track}>
        <div className={styles.meter} aria-hidden="true">
          <div style={{ width: `${percent}%` }} />
        </div>
        {stop !== undefined && (
          <div className={`${styles.stop} ${stop / max > 0.8 ? styles.nearEnd : ""}`} style={{ marginInlineStart: `${(stop / max) * 100}%` }}>
            <small>Staje na {formatCount(stop)}</small>
          </div>
        )}
      </div>
    </>
  );
}
