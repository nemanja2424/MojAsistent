"use client";

import { formatCount } from "@/lib/format";
import type { SearchUsage } from "@/lib/tavily";
import { CREDIT_CAPS, describeSpending, leastCredits, WEB_CHOICES, type WebMode } from "@/lib/web-modes";
import { Sheet } from "../Sheet";
import styles from "./chat.module.css";
import { ChoiceList } from "./ChoiceList";

/** Kako NVIDIA modeli koriste internet. ChatGPT modeli imaju svoju pretragu, pa za njih globus samo uključuje i isključuje. */
export function WebSheet({
  current,
  cap,
  usage,
  onChoose,
  onCap,
  onClose,
}: {
  current: WebMode;
  /** Najviše kredita po pitanju */
  cap: number;
  /** null kad Tavily nije podešen */
  usage: SearchUsage | null;
  onChoose: (mode: WebMode) => void;
  onCap: (cap: number) => void;
  onClose: () => void;
}) {
  const left = usage && Math.max(0, usage.monthStop - usage.month);
  const choices = WEB_CHOICES.map((choice) => ({
    ...choice,
    warning:
      left !== null && choice.needs > left
        ? `Nema dovoljno kredita: potrebno je ${choice.needs}.`
        : leastCredits(choice.id) > cap
          ? `Ne radi uz izabranu granicu: potrebno je ${leastCredits(choice.id)} kredita.`
          : choice.warning,
  }));
  return (
    <Sheet title="Internet" isDirty={false} onClose={onClose}>
      <p className={styles.sheetHint}>
        {left === null
          ? "Internet nije podešen. Nedostaje TAVILY_API_KEY."
          : `Za ovaj mesec je ostalo ${formatCount(left)} od ${formatCount(usage!.monthStop)} kredita. Pitanje koje ne traži internet ne troši ništa. Internet se gasi i kad zadržiš globus.`}
      </p>
      <div className={styles.cap}>
        <label htmlFor="credit-cap">
          Najviše kredita po pitanju
          <strong>{cap}</strong>
        </label>
        <input
          id="credit-cap"
          type="range"
          min={0}
          max={CREDIT_CAPS.length - 1}
          value={CREDIT_CAPS.indexOf(cap)}
          aria-valuetext={`${cap}`}
          aria-describedby="credit-spending"
          onChange={(event) => onCap(CREDIT_CAPS[Number(event.target.value)])}
        />
        <p id="credit-spending">
          {WEB_CHOICES.find(({ id }) => id === current)!.name}: {describeSpending(current, cap)}
        </p>
      </div>
      <ChoiceList
        choices={choices}
        currentId={current}
        onChoose={({ id }) => {
          onChoose(id);
          onClose();
        }}
      />
    </Sheet>
  );
}
