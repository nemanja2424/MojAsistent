"use client";

import { groupModels, MODELS, type ChatModel } from "@/lib/chat-models";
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
  const choose = (model: ChatModel) => {
    onChoose(model);
    onClose();
  };
  const { families, others } = groupModels(chatGpt.models);
  const textOnly = chatGpt.models.filter(({ media }) => media.image === 0);

  return (
    <Sheet title="Model" isDirty={false} onClose={onClose}>
      <section className={styles.modelGroup}>
        <h3>NVIDIA, besplatno</h3>
        <ChoiceList choices={MODELS} currentId={current.id} onChoose={choose} />
      </section>
      <section className={styles.modelGroup}>
        <h3>ChatGPT pretplata</h3>
        {chatGpt.error && (
          <p role="alert" className={ui.error}>
            {chatGpt.error}
          </p>
        )}
        {chatGpt.models.length > 0 && (
          <>
            <p className={styles.sheetHint}>
              Gledaju slike i PDF, ali ne i video. Veći broj je noviji model.
              {textOnly.length > 0 && ` Samo tekst čitaju: ${textOnly.map(({ name }) => name).join(", ")}.`}
            </p>
            <ul className={styles.families}>
              {families.map(({ name, about, versions }) => (
                <li key={name} data-current={versions.some(({ model }) => model.id === current.id) || undefined}>
                  <strong>{name}</strong>
                  {about && <p>{about}</p>}
                  <div className={ui.chips} role="group" aria-label={name}>
                    {versions.map(({ version, model }) => (
                      <button
                        key={model.id}
                        type="button"
                        className={ui.chip}
                        aria-pressed={model.id === current.id}
                        aria-label={model.name}
                        data-autofocus={model.id === current.id || undefined}
                        onClick={() => choose(model)}
                      >
                        {version}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            {others.length > 0 && (
              <ChoiceList choices={others.map((model) => ({ ...model, about: "" }))} currentId={current.id} onChoose={choose} />
            )}
          </>
        )}
        {chatGpt.canManage ? (
          <ChatGptLink isConnected={chatGpt.isConnected} />
        ) : (
          !chatGpt.isConnected && <p className={styles.hint}>Još nije povezana. Povezuje je vlasnik aplikacije.</p>
        )}
      </section>
    </Sheet>
  );
}
