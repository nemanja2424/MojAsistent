"use client";

import { Pin, PinOff } from "lucide-react";
import { useId, useState } from "react";
import { saveChannel } from "@/actions/channels";
import { deleteChat, setChatPinned } from "@/actions/chats";
import { formatCount } from "@/lib/format";
import { CHANNEL_ICONS, MAX_PURPOSE, readIcon } from "@/lib/talk-text";
import type { Chat } from "@/lib/types";
import { MAX_NAME } from "@/lib/validation";
import { useAction, useApp } from "../AppProvider";
import { ConfirmButton } from "../fields";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import { ICONS } from "./ChannelIcon";
import styles from "./channels.module.css";
import chatStyles from "./chat.module.css";

/** Nov kanal, izmena postojećeg, ili chat koji postaje kanal (`from`). */
export function ChannelSheet({
  from,
  startName = "",
  onSaved,
  onDeleted,
  onClose,
}: {
  from: Chat | null;
  /** Ime iz Rajkinog linka. */
  startName?: string;
  onSaved: (id: string) => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { others } = useApp();
  const { pending, run } = useAction();
  const id = useId();
  const isChannel = from?.kind === "channel";
  const start = {
    name: (from?.title ?? startName).slice(0, MAX_NAME), icon: readIcon(from?.icon), purpose: from?.purpose ?? "", isPrivate: from?.isPrivate ?? true,
  };
  const [draft, setDraft] = useState(start);
  const [error, setError] = useState("");
  const change = (next: Partial<typeof draft>) => {
    setDraft({ ...draft, ...next });
    setError("");
  };
  const isDirty = draft.name.trim() !== start.name || draft.icon !== start.icon || draft.purpose.trim() !== start.purpose || draft.isPrivate !== start.isPrivate;
  const names = others.join(", ");

  return (
    <Sheet title={isChannel ? "Podešavanja kanala" : from ? "Pretvori u kanal" : "Nov kanal"} isDirty={isDirty} onClose={onClose}>
      <form
        className={ui.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          if (isChannel && !isDirty) return onClose();
          run(() => saveChannel(from?.id ?? null, draft), {
            onError: setError,
            onSuccess: (result) => onSaved((result as { id: string }).id),
          });
        }}
      >
        <div className={ui.field}>
          <label htmlFor={`${id}-name`}>Naziv</label>
          <input
            id={`${id}-name`}
            className={ui.input}
            aria-describedby={`${id}-error`}
            placeholder="Kuća, Ispit, Ponude…"
            autoComplete="off"
            enterKeyHint="done"
            maxLength={MAX_NAME}
            data-autofocus={from ? undefined : ""}
            value={draft.name}
            onChange={(event) => change({ name: event.target.value })}
          />
        </div>
        <fieldset className={styles.icons}>
          <legend>Ikonica</legend>
          {CHANNEL_ICONS.map((name) => {
            const { Icon, label } = ICONS[name];
            return (
              <label key={name} title={label}>
                <input type="radio" name={`${id}-icon`} aria-label={label} checked={draft.icon === name} onChange={() => change({ icon: name })} />
                <span>
                  <Icon size={22} aria-hidden="true" />
                </span>
              </label>
            );
          })}
        </fieldset>
        <div className={ui.field}>
          <label htmlFor={`${id}-purpose`}>Šta Rajka ovde treba da zna</label>
          <textarea
            id={`${id}-purpose`}
            className={ui.input}
            rows={4}
            maxLength={MAX_PURPOSE}
            placeholder="Na primer: renoviramo stan do maja, budžet je 8.000 €. Uvek mi napiši i cenu."
            aria-describedby={`${id}-warning`}
            value={draft.purpose}
            onChange={(event) => change({ purpose: event.target.value })}
          />
          <p id={`${id}-warning`} className={chatStyles.hint}>
            Nije obavezno. {draft.purpose.length > MAX_PURPOSE * 0.8 && `${formatCount(draft.purpose.length)} od ${formatCount(MAX_PURPOSE)} znakova.`}
          </p>
        </div>
        <div>
          <label className={ui.checkLabel}>
            Zajednički kanal
            <input type="checkbox" role="switch" checked={!draft.isPrivate} aria-describedby={`${id}-shared`} onChange={(event) => change({ isPrivate: !event.target.checked })} />
          </label>
          <p id={`${id}-shared`} className={chatStyles.hint}>
            {draft.isPrivate ? "Vidiš ga samo ti." : `${names || "Drugi nalog"} vidi ceo razgovor i piše u njemu.`}
          </p>
        </div>
        {isChannel && (
          <div className={ui.buttonRow}>
            <button type="button" className="button secondary" aria-pressed={from.isPinned} disabled={pending} onClick={() => run(() => setChatPinned(from.id, !from.isPinned), { onError: setError })}>
              <span className={chatStyles.withIcon}>
                {from.isPinned ? <PinOff size={18} aria-hidden="true" /> : <Pin size={18} aria-hidden="true" />}
                {from.isPinned ? "Otkači" : "Zakači na vrh"}
              </span>
            </button>
            <ConfirmButton
              label="Obriši kanal"
              confirmLabel="Obriši zauvek?"
              hint="Briše ceo razgovor i beleške kanala. Ne može da se vrati."
              disabled={pending}
              onConfirm={() => run(() => deleteChat(from.id), { onError: setError, onSuccess: onDeleted })}
            />
          </div>
        )}
        <div className={ui.saveBar}>
          <p id={`${id}-error`} role="alert" className={ui.error}>
            {error}
          </p>
          <button type="submit" className="button" disabled={pending}>
            {pending ? "Čuvam…" : isChannel ? (isDirty ? "Sačuvaj" : "Gotovo") : from ? "Pretvori u kanal" : "Napravi kanal"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
