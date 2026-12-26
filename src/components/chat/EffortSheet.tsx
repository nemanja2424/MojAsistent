"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { describeEffort, type ChatModel } from "@/lib/chat-models";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import styles from "./chat.module.css";

/** Nivoi razmišljanja koje ima baš ovaj model. Izbor se čuva tek kad se prozor zatvori, a ne uz svaki pomeraj. */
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
  const [level, setLevel] = useState(current);
  const { levels, initial } = model.reasoning ?? { levels: [current], initial: current };
  const { name, about } = describeEffort(level);
  const index = levels.indexOf(level);
  const place = (step: number) => ({ "--at": step / Math.max(1, levels.length - 1) }) as React.CSSProperties;

  return (
    <Sheet
      title="Razmišljanje"
      isDirty={false}
      onClose={() => {
        if (level !== current) onChoose(level);
        onClose();
      }}
    >
      <div className={styles.levelHeader}>
        <strong>{name}</strong>
        <button
          type="button"
          className={ui.iconButton}
          aria-label={`Vrati na početni nivo: ${describeEffort(initial).name}`}
          title={`Vrati na početni nivo: ${describeEffort(initial).name}`}
          onClick={() => setLevel(initial)}
        >
          <RotateCcw size={20} aria-hidden="true" />
        </button>
      </div>
      <div className={styles.level} style={place(index)}>
        <input
          type="range"
          data-autofocus
          min={0}
          max={levels.length - 1}
          value={index}
          aria-label="Nivo razmišljanja"
          aria-valuetext={name}
          aria-describedby="effort-about"
          onChange={(event) => setLevel(levels[Number(event.target.value)])}
        />
        {levels.map((id, step) => step !== index && <i key={id} style={place(step)} data-on={step < index || undefined} />)}
      </div>
      <p id="effort-about" className={styles.levelAbout}>
        {about} {level === initial && "Početni nivo za ovaj model."}
      </p>
      <p className={styles.levelAbout}>{model.name}. Viši nivo je sporiji i troši više kvote.</p>
    </Sheet>
  );
}
