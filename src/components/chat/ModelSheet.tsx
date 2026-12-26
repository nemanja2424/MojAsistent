"use client";

import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";
import { MODELS, splitModels, type ChatModel } from "@/lib/chat-models";
import { ChatGptLink } from "../ChatGptLink";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import styles from "./chat.module.css";

export type ChatGptChoice = { isConnected: boolean; models: ChatModel[]; error: string; canManage: boolean };

/** Jedan red po modelu. Starije ChatGPT verzije su skupljene, osim kad je izabrana neka od njih. */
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
  const { newest, older } = splitModels(chatGpt.models);
  const row = (model: ChatModel) => {
    const isCurrent = model.id === current.id;
    return (
      <button
        key={model.id}
        type="button"
        aria-pressed={isCurrent}
        data-autofocus={isCurrent || undefined}
        onClick={() => {
          onChoose(model);
          onClose();
        }}
      >
        <strong>{model.name}</strong>
        <span>{model.about}</span>
        {isCurrent && <Check size={18} aria-hidden="true" />}
      </button>
    );
  };

  return (
    <Sheet title="Model" isDirty={false} onClose={onClose}>
      <section className={styles.modelGroup}>
        <h3>NVIDIA, besplatno</h3>
        <div className={styles.models}>{MODELS.map(row)}</div>
      </section>
      <section className={styles.modelGroup}>
        <h3>
          ChatGPT pretplata
          {chatGpt.canManage && chatGpt.isConnected && <Link href="/podesavanja/chatgpt">Veza</Link>}
        </h3>
        {chatGpt.error && (
          <p role="alert" className={ui.error}>
            {chatGpt.error}
          </p>
        )}
        {chatGpt.models.length > 0 && (
          <div className={styles.models}>
            {newest.map(row)}
            {older.length > 0 && (
              <details open={older.some(({ id }) => id === current.id)}>
                <summary>
                  Starije verzije ({older.length})
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                {older.map(row)}
              </details>
            )}
          </div>
        )}
        {!chatGpt.isConnected &&
          (chatGpt.canManage ? (
            <ChatGptLink isConnected={false} />
          ) : (
            <p className={styles.hint}>Još nije povezana. Povezuje je vlasnik aplikacije.</p>
          ))}
      </section>
      <p className={styles.modelNote}>Video gleda samo Nemotron.</p>
    </Sheet>
  );
}
