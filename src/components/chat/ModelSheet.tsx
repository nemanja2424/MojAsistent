"use client";

import { useSyncExternalStore } from "react";
import { findEffort, findModel, MODELS, type ChatModel } from "@/lib/chat-models";
import { ChatGptLink } from "../ChatGptLink";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import styles from "./chat.module.css";
import { ChoiceList } from "./ChoiceList";

const MODEL_KEY = "rajka-model";
const EFFORT_KEY = "rajka-razmisljanje:";
const VISUALS_KEY = "rajka-prikazi";

export type ChatGptChoice = { isConnected: boolean; models: ChatModel[]; error: string; canManage: boolean };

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

/** Izabrani model i nivo razmišljanja, koji se pamti za svaki model posebno. */
export function useChatModel(chatGptModels: ChatModel[]) {
  const [id, storeModel] = useStored(MODEL_KEY);
  const model = findModel(id, [...MODELS, ...chatGptModels]);
  const [effort, chooseEffort] = useStored(EFFORT_KEY + model.id);
  return { model, chooseModel: (next: ChatModel) => storeModel(next.id), effort: findEffort(model, effort), chooseEffort };
}

/** Da li Rajka sme da crta. Osnovno je isključeno, jer uputstvo za crtanje troši tokene uz svako pitanje. */
export function useVisuals(): [boolean, (isOn: boolean) => void] {
  const [value, store] = useStored(VISUALS_KEY);
  return [value === "da", (isOn) => store(isOn ? "da" : "ne")];
}

export function ModelSheet({
  current,
  chatGpt,
  onChoose,
  onClose,
}: {
  current: ChatModel;
  chatGpt: ChatGptChoice;
  onChoose: (model: ChatModel) => void;
  onClose: () => void;
}) {
  const list = (models: ChatModel[]) => (
    <ChoiceList
      choices={models}
      currentId={current.id}
      onChoose={(model) => {
        onChoose(model);
        onClose();
      }}
    />
  );

  return (
    <Sheet title="Model" isDirty={false} onClose={onClose}>
      <section className={styles.modelGroup}>
        <h3>NVIDIA, besplatno</h3>
        {list(MODELS)}
      </section>
      <section className={styles.modelGroup}>
        <h3>ChatGPT pretplata</h3>
        {chatGpt.error && (
          <p role="alert" className={ui.error}>
            {chatGpt.error}
          </p>
        )}
        {chatGpt.models.length > 0 && list(chatGpt.models)}
        {chatGpt.canManage ? (
          <ChatGptLink isConnected={chatGpt.isConnected} />
        ) : (
          !chatGpt.isConnected && <p className={styles.hint}>Još nije povezana. Povezuje je vlasnik aplikacije.</p>
        )}
      </section>
    </Sheet>
  );
}
