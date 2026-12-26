"use client";

import { Check, TriangleAlert } from "lucide-react";
import { useSyncExternalStore } from "react";
import { findModel, MODELS, type ChatModel } from "@/lib/chat-models";
import { ChatGptLink } from "../ChatGptLink";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import styles from "./chat.module.css";

const MODEL_KEY = "rajka-model";

export type ChatGptChoice = { isConnected: boolean; models: ChatModel[]; error: string; canManage: boolean };

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

/** Izabrani model se pamti na uređaju. */
export function useChatModel(chatGptModels: ChatModel[]): [ChatModel, (model: ChatModel) => void] {
  const id = useSyncExternalStore(subscribe, () => localStorage.getItem(MODEL_KEY), () => null);
  const choose = (model: ChatModel) => {
    localStorage.setItem(MODEL_KEY, model.id);
    window.dispatchEvent(new Event("storage")); // pregledač ga sam šalje samo drugim karticama
  };
  return [findModel(id, [...MODELS, ...chatGptModels]), choose];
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
    <ul className={styles.models}>
      {models.map((model) => {
        const isCurrent = model.id === current.id;
        return (
          <li key={model.id}>
            <button
              type="button"
              aria-pressed={isCurrent}
              data-autofocus={isCurrent || undefined}
              onClick={() => {
                onChoose(model);
                onClose();
              }}
            >
              <span className={styles.modelName}>
                <strong>{model.name}</strong>
                {isCurrent && <Check size={20} aria-hidden="true" />}
              </span>
              <span>{model.about}</span>
              {model.warning && (
                <span className={styles.modelWarning}>
                  <TriangleAlert size={16} aria-hidden="true" />
                  <span>{model.warning}</span>
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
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
