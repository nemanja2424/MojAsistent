"use client";

import { Hash, Pin, PinOff, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { deleteChat, renameChat, setChatPinned, setChatPrivate } from "@/actions/chats";
import type { Chat } from "@/lib/types";
import { MAX_NAME } from "@/lib/validation";
import { useAction, useApp } from "../AppProvider";
import { ConfirmButton } from "../fields";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import styles from "./chat.module.css";

/** Ime, kačenje, privatnost i brisanje. Otvara ga samo vlasnik chata. `onConvert` je null kad su kanali isključeni. */
export function ChatSheet({ chat, onConvert, onDeleted, onClose }: { chat: Chat; onConvert: (() => void) | null; onDeleted: () => void; onClose: () => void }) {
  const { others } = useApp();
  const { pending, run } = useAction();
  const id = useId();
  const [name, setName] = useState(chat.title);
  const field = useRef<HTMLInputElement>(null);
  const [isPrivate, setIsPrivate] = useState(chat.isPrivate);
  const [error, setError] = useState("");
  const isRenamed = name.trim() !== chat.title;
  const names = others.join(", ");

  return (
    <Sheet title="Podešavanja chata" isDirty={isRenamed} onClose={onClose}>
      <form
        className={ui.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          if (!isRenamed) return onClose();
          setError("");
          run(() => renameChat(chat.id, name), { onError: setError, onSuccess: onClose });
        }}
      >
        <div className={ui.field}>
          <label htmlFor={`${id}-name`}>Ime</label>
          <div className={styles.clearable}>
            <input
              ref={field}
              id={`${id}-name`}
              className={ui.input}
              aria-describedby={`${id}-error`}
              placeholder={chat.title ? undefined : "Rajka ga upisuje kad prepozna temu"}
              autoComplete="off"
              enterKeyHint="done"
              maxLength={MAX_NAME}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
            />
            {name && (
              <button
                type="button"
                className={ui.iconButton}
                aria-label="Obriši ime iz polja"
                title="Obriši ime iz polja"
                onClick={() => {
                  setName("");
                  setError("");
                  field.current?.focus(); // telefon otvara tastaturu samo ako fokus stigne odmah na dodir
                }}
              >
                <X size={20} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <div>
          <label className={ui.checkLabel}>
            Privatan chat
            <input
              type="checkbox"
              role="switch"
              checked={isPrivate}
              disabled={pending}
              aria-describedby={`${id}-private`}
              onChange={(event) => {
                const next = event.target.checked;
                setIsPrivate(next);
                setError("");
                run(() => setChatPrivate(chat.id, next), {
                  onError: (message) => {
                    setIsPrivate(!next);
                    setError(message);
                  },
                });
              }}
            />
          </label>
          <p id={`${id}-private`} className={styles.hint}>
            {isPrivate ? "Vidiš ga samo ti." : `${names || "Drugi nalog"} vidi ceo razgovor i može da piše u njemu.`}
          </p>
        </div>
        <div className={ui.buttonRow}>
          {onConvert && (
            <button type="button" className="button secondary" aria-haspopup="dialog" disabled={pending} onClick={onConvert}>
              <span className={styles.withIcon}>
                <Hash size={18} aria-hidden="true" />
                Pretvori u kanal
              </span>
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            aria-pressed={chat.isPinned}
            disabled={pending}
            onClick={() => run(() => setChatPinned(chat.id, !chat.isPinned), { onError: setError })}
          >
            <span className={styles.withIcon}>
              {chat.isPinned ? <PinOff size={18} aria-hidden="true" /> : <Pin size={18} aria-hidden="true" />}
              {chat.isPinned ? "Otkači" : "Zakači na vrh"}
            </span>
          </button>
          <ConfirmButton
            label="Obriši chat"
            confirmLabel="Obriši zauvek?"
            hint="Briše ceo razgovor. Ne može da se vrati."
            disabled={pending}
            onConfirm={() => run(() => deleteChat(chat.id), { onError: setError, onSuccess: onDeleted })}
          />
        </div>
        <div className={ui.saveBar}>
          <p id={`${id}-error`} role="alert" className={ui.error}>
            {error}
          </p>
          <button type="submit" className="button" disabled={pending}>
            {isRenamed ? "Sačuvaj ime" : "Gotovo"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
