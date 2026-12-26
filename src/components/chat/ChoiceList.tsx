"use client";

import { Check, TriangleAlert } from "lucide-react";
import styles from "./chat.module.css";

export type Choice = { id: string; name: string; about: string; warning?: string | null };

/** Spisak u kome dodir odmah bira, npr. model ili nivo razmišljanja. */
export function ChoiceList<T extends Choice>({
  choices,
  currentId,
  onChoose,
}: {
  choices: T[];
  currentId: string;
  onChoose: (choice: T) => void;
}) {
  return (
    <ul className={styles.choices}>
      {choices.map((choice) => {
        const isCurrent = choice.id === currentId;
        return (
          <li key={choice.id}>
            <button type="button" aria-pressed={isCurrent} data-autofocus={isCurrent || undefined} onClick={() => onChoose(choice)}>
              <span className={styles.choiceName}>
                <strong>{choice.name}</strong>
                {isCurrent && <Check size={20} aria-hidden="true" />}
              </span>
              {choice.about && <span>{choice.about}</span>}
              {choice.warning && (
                <span className={styles.choiceWarning}>
                  <TriangleAlert size={16} aria-hidden="true" />
                  <span>{choice.warning}</span>
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
