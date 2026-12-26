"use client";

import { useId, useState } from "react";
import { disconnect, finishChatGptSignIn } from "@/actions/chatgpt";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";
import ui from "./ui.module.css";

/** Završetak prijave na telefonu, gde povratna adresa ne može da se otvori. */
export function PasteAddress() {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const id = useId();
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      noValidate
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        setError("");
        run(() => finishChatGptSignIn(address), {
          onError: setError,
          onSuccess: () => showToast({ message: "ChatGPT je povezan." }),
        });
      }}
    >
      <div className={ui.field}>
        <label htmlFor={id}>Adresa iz pregledača</label>
        <input
          id={id}
          className={ui.input}
          type="url"
          autoComplete="off"
          placeholder="http://127.0.0.1…"
          aria-describedby={`${id}-error`}
          aria-invalid={error !== "" || undefined}
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
        <p id={`${id}-error`} role="alert" className={ui.error}>
          {error}
        </p>
      </div>
      <button type="submit" className="button" disabled={pending || address.trim() === ""}>
        {pending ? "Povezujem…" : "Završi povezivanje"}
      </button>
    </form>
  );
}

export function Disconnect() {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  return (
    <ConfirmButton
      label="Prekini vezu"
      confirmLabel="Stvarno prekini?"
      hint="ChatGPT modeli nestaju iz izbora za oba naloga; traži još jedan dodir"
      disabled={pending}
      onConfirm={() => run(disconnect, { onSuccess: () => showToast({ message: "ChatGPT više nije povezan." }) })}
    />
  );
}
