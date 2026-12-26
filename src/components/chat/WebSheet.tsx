"use client";

import { useState } from "react";
import { formatCount } from "@/lib/format";
import { capAfter, type ChatOptions, type RajkaSettings } from "@/lib/rajka-settings";
import type { SearchUsage } from "@/lib/tavily";
import { CREDIT_CAPS, describeSpending, leastCredits, WEB_CHOICES } from "@/lib/web-modes";
import { Sheet } from "../Sheet";
import styles from "./chat.module.css";
import { ChoiceList } from "./ChoiceList";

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
  const choices = WEB_CHOICES.map((choice) => ({
    ...choice,
    warning:
      free !== null && choice.needs > Math.max(...free)
        ? `Nema dovoljno kredita: potrebno je ${choice.needs}.`
        : leastCredits(choice.id) > cap
          ? `Diže granicu na ${capAfter(choice.id, { web: current, creditCap: cap }, settings)} kredita po pitanju.`
          : choice.warning,
  }));
  return (
    <Sheet title="Internet" isDirty={false} onClose={() => finish()}>
      <p className={styles.sheetHint}>
        {left === null
          ? "Internet nije podešen. Nedostaje TAVILY_API_KEY_ime."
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
          onChange={(event) => setDraft({ web: current, creditCap: CREDIT_CAPS[Number(event.target.value)] })}
        />
        <p id="credit-spending">
          {WEB_CHOICES.find(({ id }) => id === current)!.name}: {describeSpending(current, cap)}
        </p>
      </div>
      <ChoiceList
        choices={choices}
        currentId={current}
        onChoose={({ id }) => {
          const next = { web: id, creditCap: capAfter(id, { web: current, creditCap: cap }, settings) };
          // Kad opcija traži veću granicu, meni ostaje otvoren da se vidi koliko sada može da potroši.
          if (leastCredits(id) > cap) setDraft(next);
          else finish(next);
        }}
      />
    </Sheet>
  );
}
