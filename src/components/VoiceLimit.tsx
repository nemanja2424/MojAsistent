"use client";

import { Check, X } from "lucide-react";
import { useId, useState } from "react";
import { setVoiceLimit } from "@/actions/settings";
import { formatCount, parseCount } from "@/lib/format";
import { useAction, useApp } from "./AppProvider";
import styles from "./read-aloud.module.css";
import ui from "./ui.module.css";

/** Granica našeg brojača. Vidi je samo Nemanja, a server to proverava ponovo. */
export function VoiceLimit({ limit, max }: { limit: number; max: number }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const id = useId();
  /** Ono što je upisano, ili null dok je polje zatvoreno. */
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState("");

  if (text === null) {
    return (
      <button type="button" className="button secondary" onClick={() => setText(String(limit))}>
        Promeni ograničenje
      </button>
    );
  }

  const close = () => {
    setText(null);
    setError("");
  };

  return (
    <form
      noValidate
      className={styles.limit}
      onSubmit={(event) => {
        event.preventDefault();
        const value = parseCount(text);
        if (value === limit) {
          close();
          return;
        }
        if (value === null || value < 1 || value > max) {
          setError(`Upiši ceo broj od 1 do ${formatCount(max)}.`);
          return;
        }
        setError("");
        run(() => setVoiceLimit(value), {
          onError: setError,
          onSuccess: () => {
            close();
            showToast({ message: `Novo ograničenje: ${formatCount(value)} znakova.` });
          },
        });
      }}
    >
      <label htmlFor={`${id}-input`}>Ograničenje, najviše {formatCount(max)}</label>
      <div>
        <input
          id={`${id}-input`}
          className={ui.input}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={11}
          aria-describedby={id}
          aria-invalid={error ? true : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError("");
          }}
        />
        <button
          type="submit"
          className="button secondary"
          aria-label="Sačuvaj ograničenje"
          title="Sačuvaj ograničenje"
          disabled={pending}
        >
          <Check size={22} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="button secondary"
          aria-label="Otkaži promenu"
          title="Otkaži promenu"
          disabled={pending}
          onClick={close}
        >
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      <p id={id} role="alert" className={ui.error}>
        {error}
      </p>
    </form>
  );
}
