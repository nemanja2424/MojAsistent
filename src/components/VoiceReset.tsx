"use client";

import { resetVoice } from "@/actions/settings";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";

export function VoiceReset() {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  return (
    <ConfirmButton
      label="Resetuj brojač"
      confirmLabel="Vrati na nulu?"
      hint="Vraća potrošnju na nulu, traži još jedan dodir"
      disabled={pending}
      onConfirm={() => run(resetVoice, { onSuccess: () => showToast({ message: "Brojač je vraćen na nulu." }) })}
    />
  );
}
