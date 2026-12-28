"use client";

import { useOptimistic } from "react";
import { saveHasChannels } from "@/actions/settings";
import { useAction, useApp } from "./AppProvider";
import { SettingsGroup, SettingsSwitch } from "./SettingsRow";

/** Vidi ga samo vlasnik aplikacije. */
export function ChannelsSwitch({ saved }: { saved: boolean }) {
  const { showToast } = useApp();
  const { run } = useAction();
  const [isOn, apply] = useOptimistic(saved);
  return (
    <SettingsGroup id="channels-title" title="Kanali" note="Važi za sve naloge, a menjaš ga samo ti.">
      <SettingsSwitch
        id="kanali"
        title="Omogući kanale"
        value={isOn ? "Vide se „Sve“, kanali i njihovi poslovi" : "Vide se samo chatovi. Kanali su sačuvani."}
        isOn={isOn}
        onChange={(next) => run(() => saveHasChannels(next), { optimistic: () => apply(next), onError: (message) => showToast({ message }) })}
      />
    </SettingsGroup>
  );
}
