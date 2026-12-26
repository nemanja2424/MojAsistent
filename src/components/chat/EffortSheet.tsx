"use client";

import { describeEffort, type ChatModel } from "@/lib/chat-models";
import { Sheet } from "../Sheet";
import styles from "./chat.module.css";
import { ChoiceList } from "./ChoiceList";

/** Nivoi razmišljanja koje ima baš ovaj model. */
export function EffortSheet({
  model,
  current,
  onChoose,
  onClose,
}: {
  model: ChatModel;
  current: string;
  onChoose: (effort: string) => void;
  onClose: () => void;
}) {
  const choices = (model.reasoning?.levels ?? []).map((id) => {
    const { name, about } = describeEffort(id);
    return { id, name, about: id === model.reasoning?.initial ? `${about} Početni nivo za ovaj model.`.trim() : about };
  });
  return (
    <Sheet title="Razmišljanje" isDirty={false} onClose={onClose}>
      <p className={styles.sheetHint}>{model.name}. Viši nivo je sporiji i troši više kvote.</p>
      <ChoiceList
        choices={choices}
        currentId={current}
        onChoose={({ id }) => {
          onChoose(id);
          onClose();
        }}
      />
    </Sheet>
  );
}
