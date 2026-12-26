import { formatCount } from "@/lib/format";
import type { SearchUsage as Usage } from "@/lib/tavily";
import { Meter } from "./Meter";
import styles from "./read-aloud.module.css";
import ui from "./ui.module.css";

/** Koliko je besplatnih pretraga interneta potrošeno. */
export function SearchUsage({ month, monthLimit, monthStop }: Usage) {
  return (
    <div className={`${styles.usage} ${styles.apart}`}>
      <Meter title="Pretraga interneta, ovaj mesec" value={month} max={monthLimit} unit="Tavily kredita" />
      <p className={ui.muted}>
        Zajedno za sve naloge. Jedna pretraga je jedan kredit, a pitanje troši najviše tri. Staje na {formatCount(monthStop)}, a
        svakog prvog u mesecu kreće od nule.
      </p>
      <p className={ui.muted}>Broji se samo pretraga za Nemotron i Qwen. ChatGPT modeli pretražuju preko svoje pretplate.</p>
    </div>
  );
}
