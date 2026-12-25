"use client";

import { Check, TriangleAlert } from "lucide-react";
import { useSyncExternalStore } from "react";
import { findModel, MODELS, type ChatModel } from "@/lib/chat-models";
import { Sheet } from "../Sheet";
import styles from "./chat.module.css";

const MODEL_KEY = "rajka-model";

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

/** Izabrani model se pamti na uređaju. */
export function useChatModel(): [ChatModel, (model: ChatModel) => void] {
  const id = useSyncExternalStore(subscribe, () => localStorage.getItem(MODEL_KEY), () => null);
  const choose = (model: ChatModel) => {
    localStorage.setItem(MODEL_KEY, model.id);
    window.dispatchEvent(new Event("storage")); // pregledač ga sam šalje samo drugim karticama
  };
  return [findModel(id), choose];
}

export function ModelSheet({
  current,
  onChoose,
  onClose,
}: {
  current: ChatModel;
  onChoose: (model: ChatModel) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="Model" isDirty={false} onClose={onClose}>
      <ul className={styles.models}>
        {MODELS.map((model) => {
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
    </Sheet>
  );
}
