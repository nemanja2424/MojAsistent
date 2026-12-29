"use client";

import { ExternalLink, FileStack } from "lucide-react";
import { useState } from "react";
import { connectAsiDocs, disconnectAsiDocs } from "@/actions/asi-docs";
import { DOCS_URL } from "@/lib/docs-info";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";
import { SettingsButton, SettingsGroup } from "./SettingsRow";
import settings from "./settings.module.css";
import { Sheet } from "./Sheet";
import ui from "./ui.module.css";

/** `name` je ime koje ključ ima u ASI Docs-u, ili null kad nije povezan. */
export function AsiDocs({ name }: { name: string | null }) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  const isConnected = name !== null;
  return (
    <>
      <SettingsGroup id="docs-title" title="Povezane aplikacije" note="Samo za tvoj nalog.">
        <SettingsButton
          id="asi-docs"
          Icon={FileStack}
          title={isConnected ? "ASI Docs" : "Poveži ASI Docs"}
          value={isConnected ? ["Povezan", name].filter(Boolean).join(" · ") : "Da Rajka čita i menja verzije, planove i dijagrame"}
          onClick={() => setIsOpen(true)}
        />
      </SettingsGroup>
      {isOpen && (isConnected ? <ConnectedSheet name={name} onClose={close} /> : <KeySheet onClose={close} />)}
    </>
  );
}

function KeySheet({ onClose }: { onClose: () => void }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  return (
    <Sheet title="Poveži ASI Docs" isDirty={key.trim() !== ""} onClose={onClose}>
      <form
        noValidate
        className={ui.form}
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          run(() => connectAsiDocs(key), {
            onError: setError,
            onSuccess: () => {
              onClose();
              showToast({ message: "ASI Docs je povezan." });
            },
          });
        }}
      >
        <div className={ui.field}>
          <label htmlFor="docs-key">API ključ</label>
          <p id="docs-key-hint" className={settings.hint}>
            Napravi ga u ASI Docs-u i nalepi ovde. Rajka tamo sme samo ono što sme i taj ključ.
          </p>
          <input
            id="docs-key"
            className={ui.input}
            type="password"
            autoComplete="off"
            data-autofocus
            aria-describedby="docs-key-hint docs-key-warning docs-key-error"
            aria-invalid={error !== "" || undefined}
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        </div>
        <p id="docs-key-warning" className={settings.warning}>
          Ono što Rajka tamo pročita ide NVIDIA-i, koja sme da ga koristi za svoje modele, a uz GPT modele OpenAI-ju.
        </p>
        <div className={ui.saveBar}>
          <p id="docs-key-error" role="alert" className={ui.error}>
            {error}
          </p>
          <button type="submit" className="button" disabled={pending || key.trim() === ""}>
            {pending ? "Povezujem…" : "Poveži"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

function ConnectedSheet({ name, onClose }: { name: string; onClose: () => void }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  return (
    <Sheet title="ASI Docs" isDirty={false} onClose={onClose}>
      <div className={ui.form}>
        <p>
          Povezan{name && <> kao <strong>{name}</strong></>}. Rajka ga gleda i menja kad joj to kažeš, u privatnim chatovima.
        </p>
        <a href={DOCS_URL} target="_blank" rel="noreferrer" className={`button ${settings.wide}`}>
          Otvori ASI Docs
          <ExternalLink size={18} aria-hidden="true" />
        </a>
        <ConfirmButton
          label="Prekini vezu"
          confirmLabel="Stvarno prekini?"
          hint="Rajka više neće videti ASI Docs; traži još jedan dodir"
          disabled={pending}
          onConfirm={() =>
            run(disconnectAsiDocs, {
              onSuccess: () => {
                onClose();
                showToast({ message: "ASI Docs više nije povezan." });
              },
            })
          }
        />
      </div>
    </Sheet>
  );
}
