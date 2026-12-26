import type { VoiceUsage as Usage } from "@/lib/google-voice";
import { Meter } from "./Meter";
import styles from "./read-aloud.module.css";
import ui from "./ui.module.css";
import { VoiceLimit } from "./VoiceLimit";
import { VoiceReset } from "./VoiceReset";

export function VoiceUsage({ used, limit, month, monthLimit, monthStop, canManage }: Usage & { canManage: boolean }) {
  return (
    <>
      <p>Zajedno za sve naloge.</p>
      <div className={styles.usage}>
        <Meter title="Naš brojač" value={used} max={limit} unit="znakova" />
        <p className={ui.muted}>Ne kreće sam od nule, resetuje ga samo Nemanja.</p>
        {canManage && (
          <div className={styles.usageActions}>
            <VoiceLimit limit={limit} max={monthStop} />
            <VoiceReset />
          </div>
        )}
      </div>
      <div className={styles.usage}>
        <Meter title="Google, ovaj mesec" value={month} max={monthLimit} unit="znakova" stop={monthStop} />
        <p className={ui.muted}>Sve poslato Google-u. Kreće od nule svakog prvog u mesecu.</p>
      </div>
    </>
  );
}
