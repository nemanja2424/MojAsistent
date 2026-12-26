"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { formatCount } from "@/lib/format";
import type { SearchUsage as Usage } from "@/lib/tavily";
import { Meter } from "./Meter";
import styles from "./read-aloud.module.css";
import { Sheet } from "./Sheet";
import ui from "./ui.module.css";

/** Koliko je besplatnih kredita za internet potrošeno, ukupno i po ključu. */
export function SearchUsage({ month, monthLimit, monthStop, keys }: Usage) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <div className={`${styles.usage} ${styles.apart}`}>
        <div className={styles.opener}>
          <Meter title="Internet, ovaj mesec" value={month} max={monthLimit} unit="Tavily kredita" stop={monthStop} />
          <button type="button" aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
            Potrošnja po ključu ({keys.length})
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <p className={ui.muted}>
          Zajedno za sve naloge, a svakog prvog u mesecu kreće od nule. Broji se samo internet za Nemotron i Qwen. ChatGPT modeli
          pretražuju preko svoje pretplate.
        </p>
      </div>
      {isOpen && (
        <Sheet title="Tavily ključevi" isDirty={false} onClose={() => setIsOpen(false)}>
          <p className={ui.muted}>Svako pitanje koristi jedan ključ, i to onaj koji je do tada najmanje potrošio.</p>
          {keys.map(({ name, used, limit, stop, problem }) => (
            <div key={name} className={`${styles.usage} ${styles.apart}`}>
              <Meter title={name} value={used} max={limit} unit="kredita" stop={stop} />
              <p className={ui.muted}>Ostalo je još {formatCount(Math.max(0, stop - used))} do granice.</p>
              {problem && <p className={ui.error}>{problem}</p>}
            </div>
          ))}
        </Sheet>
      )}
    </>
  );
}
