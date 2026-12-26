"use client";

import { useOptimistic, useState, useSyncExternalStore } from "react";
import { setChatModel } from "@/actions/chats";
import { findEffort, findModel, MODELS, type ChatModel, type ModelChoice } from "@/lib/chat-models";
import type { Chat } from "@/lib/types";
import { findCreditCap, findWebChoice, type WebMode } from "@/lib/web-modes";
import { useAction } from "../AppProvider";

const MODEL_KEY = "rajka-model";
const EFFORT_KEY = "rajka-razmisljanje:";
const VISUALS_KEY = "rajka-prikazi";
const WEB_KEY = "rajka-internet";
const WEB_MODE_KEY = "rajka-internet-nacin";
const CREDIT_CAP_KEY = "rajka-internet-granica";

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

/** Izbor koji se pamti na uređaju. */
function useStored(key: string): [string | null, (value: string) => void] {
  const value = useSyncExternalStore(subscribe, () => localStorage.getItem(key), () => null);
  const store = (next: string) => {
    localStorage.setItem(key, next);
    window.dispatchEvent(new Event("storage")); // pregledač ga sam šalje samo drugim karticama
  };
  return [value, store];
}

/**
 * Model i razmišljanje ovog chata, isti na svim uređajima. Dok chat ne postoji, važi poslednji izbor za nov chat
 * na ovom uređaju, a sa prvim pitanjem ga server upisuje u chat.
 */
export function useChatModel(chat: Chat | null, chatGptModels: ChatModel[]) {
  const { run } = useAction();
  const models = [...MODELS, ...chatGptModels];
  const [newModelId, storeNewModel] = useStored(MODEL_KEY);
  const newModel = findModel(newModelId, models);
  const [newEffort, storeNewEffort] = useStored(EFFORT_KEY + newModel.id);
  const [newThink, setNewThink] = useState(false);

  // Stari chatovi još nemaju svoj model.
  const saved = chat?.model ? chat : { model: newModel.id, effort: newEffort, think: chat ? false : newThink };
  const [pending, setPending] = useOptimistic<(ModelChoice & { chatId: string }) | null>(null);
  const current = pending && pending.chatId === chat?.id ? pending : saved;
  const model = findModel(current.model, models);
  const effort = findEffort(model, current.effort);
  const { think } = current;

  const save = (chatId: string, choice: ModelChoice) =>
    run(() => setChatModel(chatId, choice), { optimistic: () => setPending({ ...choice, chatId }) });

  return {
    model,
    effort,
    think,
    chooseModel: (next: ChatModel) => {
      if (!chat) storeNewModel(next.id);
      // Nivoi se razlikuju po modelu, pa drugi model kreće od svog početnog.
      else if (next.id !== model.id) save(chat.id, { model: next.id, effort: findEffort(next, null), think });
    },
    chooseEffort: (next: string) => (chat ? save(chat.id, { model: model.id, effort: next, think }) : storeNewEffort(next)),
    chooseThink: (next: boolean) => (chat ? save(chat.id, { model: model.id, effort, think: next }) : setNewThink(next)),
  };
}

function useStoredFlag(key: string): [boolean, (isOn: boolean) => void] {
  const [value, store] = useStored(key);
  return [value === "da", (isOn) => store(isOn ? "da" : "ne")];
}

// Osnovno je isključeno, jer uputstva za crtanje i pretragu troše tokene uz svako pitanje.
/** Da li Rajka sme da crta. */
export const useVisuals = () => useStoredFlag(VISUALS_KEY);
/** Da li ChatGPT modeli smeju da pretražuju internet. */
export const useWeb = () => useStoredFlag(WEB_KEY);
/** Kako NVIDIA modeli koriste internet. */
export function useWebMode(): [WebMode, (mode: WebMode) => void] {
  const [value, store] = useStored(WEB_MODE_KEY);
  return [findWebChoice(value).id, store];
}
/** Najviše kredita koje jedno pitanje sme da potroši. */
export function useCreditCap(): [number, (cap: number) => void] {
  const [value, store] = useStored(CREDIT_CAP_KEY);
  return [findCreditCap(Number(value)), (cap) => store(String(cap))];
}
