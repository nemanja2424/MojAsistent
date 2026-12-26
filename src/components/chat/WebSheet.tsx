"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { formatCount } from "@/lib/format";
import { capAfter, type ChatOptions, type RajkaSettings } from "@/lib/rajka-settings";
import type { SearchUsage } from "@/lib/tavily";
import { capsFor, describeSpending, leastCredits, WEB_CHOICES } from "@/lib/web-modes";
import { Sheet } from "../Sheet";
import styles from "./chat.module.css";

/** Kako NVIDIA modeli koriste internet. ChatGPT modeli imaju svoju pretragu, pa za njih globus samo uključuje i isključuje. Izbor se čuva tek kad se prozor zatvori. */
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
  const finish = (next = { web: current, creditCap: cap }) => {
    if (next.web !== web || next.creditCap !== creditCap) onChoose(next);
    onClose();
  };
  // Pitanje koristi samo jedan ključ, pa opcija mora da stane u onaj sa najviše kredita.
  const free = usage && usage.keys.map(({ used, stop, problem }) => (problem ? 0 : Math.max(0, stop - used)));
  const left = free && free.reduce((sum, credits) => sum + credits, 0);
  const caps = capsFor(current);
  const most = free ? Math.max(...free) : Infinity;
  return (
    <Sheet title="Internet" isDirty={false} onClose={() => finish()}>
      <div className={styles.models}>
        {WEB_CHOICES.map(({ id, name, brief, needs }) => {
          const isCurrent = id === current;
          const next = { web: id, creditCap: capAfter(id, { web: current, creditCap: cap }, settings) };
          const isRaised = leastCredits(id) > cap;
          const warning = needs > most ? "Nema dovoljno kredita" : isRaised ? `Diže granicu na ${next.creditCap}` : null;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={isCurrent}
              data-autofocus={isCurrent || undefined}
              // Kad opcija traži veću granicu, meni ostaje otvoren da se vidi koliko sada može da potroši.
              onClick={() => (isRaised ? setDraft(next) : finish(next))}
            >
              <strong>{name}</strong>
              <span data-warning={warning !== null || undefined}>{warning ?? brief}</span>
              {isCurrent && <Check size={18} aria-hidden="true" />}
            </button>
          );
        })}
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
          {describeSpending(current, cap)}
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
