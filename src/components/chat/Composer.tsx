"use client";

import { ArrowUp, Brain, Square, X } from "lucide-react";
import { formatCount } from "@/lib/format";
import { MAX_MESSAGE } from "@/lib/validation";
import ui from "../ui.module.css";
import styles from "./chat.module.css";

type Props = {
  ref: React.Ref<HTMLTextAreaElement>;
  text: string;
  onText: (text: string) => void;
  think: boolean;
  onThink: (think: boolean) => void;
  isBusy: boolean;
  /** null dok server ne potvrdi pitanje, jer dotle nema šta da se zaustavi. */
  onStop: (() => void) | null;
  onSend: (text: string) => void;
  /** Postoji samo dok se menja poslednje pitanje. */
  onCancelEdit: (() => void) | null;
  error: string;
};

export function Composer({ ref, text, onText, think, onThink, isBusy, onStop, onSend, onCancelEdit, error }: Props) {
  const isTooLong = text.trim().length > MAX_MESSAGE;
  const canSend = !isBusy && !isTooLong && text.trim() !== "";
  const problem = isTooLong
    ? `Poruka ima ${formatCount(text.trim().length)} znakova, a može najviše ${formatCount(MAX_MESSAGE)}.`
    : error;
  const send = () => {
    if (canSend) onSend(text.trim());
  };

  return (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <p id="chat-error" role="alert" className={ui.error}>
        {problem}
      </p>
      {onCancelEdit && (
        <div className={styles.editing}>
          <span>Menjaš poslednje pitanje</span>
          <button
            type="button"
            className={ui.iconButton}
            aria-label="Odustani od izmene"
            title="Odustani od izmene"
            onClick={onCancelEdit}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className={styles.box}>
        <textarea
          ref={ref}
          rows={1}
          aria-label="Poruka za Rajku"
          aria-describedby="chat-error"
          aria-invalid={isTooLong || undefined}
          placeholder="Pitaj Rajku"
          value={text}
          onChange={(event) => onText(event.target.value)}
          onKeyDown={(event) => {
            // Na telefonu Enter pravi novi red, a šalje se dugmetom.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            if (window.matchMedia("(pointer: coarse)").matches) return;
            event.preventDefault();
            send();
          }}
        />
        <div className={styles.boxActions}>
          <button
            type="button"
            className={styles.think}
            aria-pressed={think}
            title="Sporije, ali tačnije kod računanja, koda i težih pitanja"
            onClick={() => onThink(!think)}
          >
            <Brain size={18} aria-hidden="true" />
            Razmisli duže
          </button>
          {isBusy ? (
            <button
              type="button"
              className={styles.stop}
              aria-label="Zaustavi"
              title="Zaustavi"
              disabled={!onStop}
              onClick={onStop ?? undefined}
            >
              <Square size={16} fill="currentColor" aria-hidden="true" />
            </button>
          ) : (
            <button type="submit" className={styles.send} aria-label="Pošalji" title="Pošalji" disabled={!canSend}>
              <ArrowUp size={22} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
