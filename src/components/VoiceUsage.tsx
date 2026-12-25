import type { VoiceUsage as Usage } from "@/lib/google-voice";
import { formatCount } from "@/lib/format";
import styles from "./read-aloud.module.css";
import ui from "./ui.module.css";
import { VoiceLimit } from "./VoiceLimit";
import { VoiceReset } from "./VoiceReset";

/** `stop` crta crtu na mestu gde čitanje staje, ako je to pre kraja trake. */
function Meter({ title, value, max, stop }: { title: string; value: number; max: number; stop?: number }) {
  const percent = Math.min(100, Math.floor((value / max) * 100));
  return (
    <>
      <h3>{title}</h3>
      <p>
        <strong>{formatCount(value)}</strong> od {formatCount(max)} znakova
        <span>{percent}%</span>
      </p>
      <div className={styles.track}>
        <div className={styles.meter} aria-hidden="true">
          <div style={{ width: `${percent}%` }} />
        </div>
        {stop !== undefined && (
          <div className={styles.stop} style={{ marginInlineStart: `${(stop / max) * 100}%` }}>
            <small>Staje na {formatCount(stop)}</small>
          </div>
        )}
      </div>
    </>
  );
}

export function VoiceUsage({ used, limit, month, monthLimit, monthStop, canManage }: Usage & { canManage: boolean }) {
  return (
    <section className={ui.section} aria-labelledby="voice-title">
      <h2 id="voice-title">Glas za čitanje</h2>
      <p className={ui.muted}>Zajedno za sve naloge.</p>
      <div className={styles.usage}>
        <Meter title="Naš brojač" value={used} max={limit} />
        <p className={ui.muted}>Ne kreće sam od nule, resetuje ga samo Nemanja.</p>
        {canManage && (
          <>
            <VoiceLimit limit={limit} max={monthStop} />
            <VoiceReset />
          </>
        )}
      </div>
      <div className={styles.usage}>
        <Meter title="Google, ovaj mesec" value={month} max={monthLimit} stop={monthStop} />
        <p className={ui.muted}>Sve poslato Google-u. Kreće od nule svakog prvog u mesecu.</p>
      </div>
    </section>
  );
}
