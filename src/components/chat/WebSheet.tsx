"use client";

import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { formatCount } from "@/lib/format";
import { capAfter, type ChatOptions, type RajkaSettings } from "@/lib/rajka-settings";
import type { SearchUsage } from "@/lib/tavily";
import { capsFor, describeSpending, findWebChoice, leastCredits, WEB_CHOICES, type WebChoice } from "@/lib/web-modes";
import { Sheet } from "../Sheet";
import styles from "./chat.module.css";

/** Stoje odmah na vrhu, a ostale su skupljene. */
const isMain = ({ id }: Pick<WebChoice, "id">) => id === "off" || id === "agent";
const OTHERS = WEB_CHOICES.filter((choice) => !isMain(choice));

/** Kako NVIDIA modeli koriste internet. ChatGPT modeli imaju svoju pretragu, pa za njih globus samo uključuje i isključuje. Izbor ne zatvara prozor, da može da se namesti i granica, a čuva se tek kad se prozor zatvori. */
export function WebSheet({
  web,
  creditCap,
  settings,
  usage,
  onChoose,
  onClose,
}: {
  settings: Pick<RajkaSettings, "creditCap" | "taskCredits">;
  /** null kad Tavily nije podešen */
  usage: SearchUsage | null;
  onChoose: (next: Pick<ChatOptions, "web" | "creditCap">) => void;
  onClose: () => void;
} & Pick<ChatOptions, "web" | "creditCap">) {
  const [{ web: current, creditCap: cap }, setDraft] = useState({ web, creditCap });
  const [startsOpen] = useState(!isMain({ id: web }));
  const finish = () => {
    if (current !== web || cap !== creditCap) onChoose({ web: current, creditCap: cap });
    onClose();
  };
  // Pitanje koristi samo jedan ključ, pa opcija mora da stane u onaj sa najviše kredita.
  const free = usage && usage.keys.map(({ used, stop, problem }) => (problem ? 0 : Math.max(0, stop - used)));
  const left = free && free.reduce((sum, credits) => sum + credits, 0);
  const caps = capsFor(current);
  const most = free ? Math.max(...free) : Infinity;
  const row = ({ id, name, brief, needs }: WebChoice) => {
    const isCurrent = id === current;
    const next = { web: id, creditCap: capAfter(id, { web: current, creditCap: cap }, settings) };
    const warning = needs > most ? "Nema dovoljno kredita" : leastCredits(id) > cap ? `Diže granicu na ${next.creditCap}` : null;
    return (
      <button key={id} type="button" aria-pressed={isCurrent} data-autofocus={id === web || undefined} onClick={() => setDraft(next)}>
        <strong>{name}</strong>
        <span data-warning={warning !== null || undefined}>{warning ?? brief}</span>
        {isCurrent && <Check size={18} aria-hidden="true" />}
      </button>
    );
  };
  return (
    <Sheet title="Internet" isDirty={false} onClose={finish}>
      <div className={styles.models}>
        {WEB_CHOICES.filter(isMain).map(row)}
        <details open={startsOpen}>
          <summary>
            Druge opcije ({OTHERS.length})
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          {OTHERS.map(row)}
        </details>
      </div>
      <div className={styles.cap}>
        <label htmlFor="credit-cap">
          Najviše kredita po pitanju
          <strong>{formatCount(cap)}</strong>
        </label>
        <input
          id="credit-cap"
          type="range"
          min={0}
          max={caps.length - 1}
          value={caps.indexOf(cap)}
          aria-valuetext={`${cap}`}
          aria-describedby="credit-spending"
          onChange={(event) => setDraft({ web: current, creditCap: caps[Number(event.target.value)] })}
        />
        <p id="credit-spending">
          {findWebChoice(current).name}: {describeSpending(current, cap)}
        </p>
      </div>
      <p className={styles.sheetHint}>
        {left === null
          ? "Internet nije podešen. Nedostaje TAVILY_API_KEY_ime."
          : `Ostalo je ${formatCount(left)} od ${formatCount(usage!.monthStop)} kredita za ovaj mesec. Šta koja opcija radi piše u Pomoći.`}
      </p>
    </Sheet>
  );
}
