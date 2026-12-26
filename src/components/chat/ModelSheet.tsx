"use client";

import { MODELS, type ChatModel } from "@/lib/chat-models";
import { ChatGptLink } from "../ChatGptLink";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import styles from "./chat.module.css";
import { ChoiceList } from "./ChoiceList";

export type ChatGptChoice = { isConnected: boolean; models: ChatModel[]; error: string; canManage: boolean };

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
