"use client";

import { House, KeyRound, Lock, Tag, UserRound } from "lucide-react";
import { useOptimistic, useState } from "react";
import { changePassword, renameMyself, setDefaultArea, setNewItemsPrivate, setStartPage, signOutDevices } from "@/actions/account";
import { START_PAGES, type StartPage } from "@/lib/start-page";
import type { ActionResult } from "@/lib/types";
import { MAX_ACCOUNT_NAME } from "@/lib/validation";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";
import { SettingsButton, SettingsSelect, SettingsSwitch } from "./SettingsRow";
import settings from "./settings.module.css";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

/** Prozor sa poljima, greškom i dugmetom „Sačuvaj“. */
function FormSheet({
  title,
  isDirty,
  onSave,
  success,
  onClose,
  children,
}: {
  title: string;
  isDirty: boolean;
  onSave: () => Promise<ActionResult>;
  success: string;
  onClose: () => void;
  children: (hasError: boolean) => React.ReactNode;
}) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const [error, setError] = useState("");
  return (
    <Sheet title={title} isDirty={isDirty} onClose={onClose}>
      <form
        noValidate
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          setError("");
          run(onSave, {
            onError: setError,
            onSuccess: () => {
              onClose();
              showToast({ message: success });
            },
          });
        }}
      >
        {children(error !== "")}
        <div className={styles.saveBar}>
          <p id="account-error" role="alert" className={styles.error}>
            {error}
          </p>
          <button type="submit" className="button" disabled={pending || !isDirty}>
            {pending ? "Čuvam…" : "Sačuvaj"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

function NameSheet({ onClose }: { onClose: () => void }) {
  const { user } = useApp();
  const [name, setName] = useState(user.name);
  return (
    <FormSheet title="Ime" isDirty={name.trim() !== user.name} onSave={() => renameMyself(name)} success="Ime je promenjeno." onClose={onClose}>
      {(hasError) => (
        <div className={styles.field}>
          <label htmlFor="account-name">Tvoje ime</label>
          <p id="account-name-hint" className={settings.hint}>
            Stoji na prijavi i uz ono što deliš, a po njemu te zove i Rajka.
          </p>
          <input
            id="account-name"
            data-autofocus
            className={styles.input}
            aria-describedby="account-name-hint account-error"
            aria-invalid={hasError || undefined}
            value={name}
            maxLength={MAX_ACCOUNT_NAME}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      )}
    </FormSheet>
  );
}

function PasswordSheet({ onClose }: { onClose: () => void }) {
  const { user } = useApp();
  const [fields, setFields] = useState({ current: "", password: "", repeat: "" });
  const [isVisible, setIsVisible] = useState(false);
  const inputs = [
    { name: "current", label: "Sadašnja lozinka", autoComplete: "current-password", hint: "" },
    { name: "password", label: "Nova lozinka", autoComplete: "new-password", hint: "Najmanje 8 znakova." },
    { name: "repeat", label: "Ponovi novu lozinku", autoComplete: "new-password", hint: "" },
  ] as const;
  return (
    <FormSheet
      title="Lozinka"
      isDirty={Object.values(fields).some(Boolean)}
      onSave={() => changePassword(fields.current, fields.password, fields.repeat)}
      success="Lozinka je promenjena, a ostali uređaji su odjavljeni."
      onClose={onClose}
    >
      {(hasError) => (
        <>
          {/* Po ovome pregledač zna čiju lozinku da ponudi i sačuva. */}
          <input className={styles.srOnly} type="text" autoComplete="username" value={user.name} readOnly tabIndex={-1} aria-hidden="true" />
          {inputs.map(({ name, label, autoComplete, hint }) => (
            <div key={name} className={styles.field}>
              <label htmlFor={`account-${name}`}>{label}</label>
              <input
                id={`account-${name}`}
                data-autofocus={name === "current" || undefined}
                className={styles.input}
                type={isVisible ? "text" : "password"}
                autoComplete={autoComplete}
                maxLength={200}
                aria-describedby={hint ? `account-${name}-hint account-error` : "account-error"}
                aria-invalid={hasError || undefined}
                value={fields[name]}
                onChange={(event) => setFields({ ...fields, [name]: event.target.value })}
              />
              {hint && (
                <p id={`account-${name}-hint`} className={settings.hint}>
                  {hint}
                </p>
              )}
            </div>
          ))}
          <label className={styles.checkLabel}>
            Prikaži lozinke
            <input type="checkbox" role="switch" checked={isVisible} onChange={(event) => setIsVisible(event.target.checked)} />
          </label>
          <p className={settings.hint}>Posle promene ostaješ prijavljen ovde, a na ostalim uređajima se prijavljuješ ponovo.</p>
        </>
      )}
    </FormSheet>
  );
}

export function NameAndPassword() {
  const { user } = useApp();
  const [open, setOpen] = useState<"name" | "password" | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <SettingsButton id="ime" Icon={UserRound} title="Ime" value={user.name} onClick={() => setOpen("name")} />
      <SettingsButton id="lozinka" Icon={KeyRound} title="Lozinka" value="Promeni lozinku" onClick={() => setOpen("password")} />
      {open === "name" && <NameSheet onClose={close} />}
      {open === "password" && <PasswordSheet onClose={close} />}
    </>
  );
}

export function StartPageRow({ saved }: { saved: StartPage }) {
  const { run } = useAction();
  const [page, setPage] = useOptimistic(saved);
  return (
    <SettingsSelect
      id="pocetna-strana"
      Icon={House}
      title="Početna strana"
      value="Otvara se kad uđeš u aplikaciju"
      options={[...START_PAGES]}
      selected={page}
      onChange={(next) => run(() => setStartPage(next), { optimistic: () => setPage(next) })}
    />
  );
}

/** Sa čim počinje nova obaveza. U njoj se i dalje sve menja dodirom. */
export function NewItemRows() {
  const { areas, others, newItems } = useApp();
  const { run } = useAction();
  const [{ isPrivate, areaId }, apply] = useOptimistic(newItems, (current, change: Partial<typeof newItems>) => ({ ...current, ...change }));
  return (
    <>
      <SettingsSwitch
        id="vidljivost"
        Icon={Lock}
        title="Default vidljivost obaveza"
        value={isPrivate ? "Vidiš ih samo ti, dok ih ne podeliš" : `Odmah ih ${others.length > 1 ? "vide" : "vidi"} i ${others.join(" i ") || "drugi nalog"}`}
        isOn={isPrivate}
        onChange={(next) => run(() => setNewItemsPrivate(next), { optimistic: () => apply({ isPrivate: next }) })}
      />
      <SettingsSelect
        id="default-oblast"
        Icon={Tag}
        title="Default oblast obaveze"
        value="Kad je ne napišeš u tekstu"
        options={[{ value: "", label: "Bez oblasti" }, ...areas.filter((area) => !area.archived).map(({ id, name }) => ({ value: id, label: name }))]}
        selected={areaId ?? ""}
        onChange={(next) => run(() => setDefaultArea(next || null), { optimistic: () => apply({ areaId: next || null }) })}
      />
    </>
  );
}

export type Device = { id: string; name: string; used: string; isCurrent: boolean };

export function Devices({ devices }: { devices: Device[] }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  return (
    <>
      <ul className={styles.list}>
        {devices.map(({ id, name, used, isCurrent }) => (
          <li key={id} className={`${styles.item} ${styles.archived}`}>
            <div>
              <p>{name}</p>
              <p className={styles.meta}>{isCurrent ? "Ovaj uređaj" : used}</p>
            </div>
            {!isCurrent && (
              <ConfirmButton
                label="Odjavi"
                confirmLabel="Stvarno odjavi?"
                hint="Za ponovni ulaz tražiće lozinku"
                disabled={pending}
                onConfirm={() => run(() => signOutDevices(id), { onSuccess: () => showToast({ message: `Odjavljeno: ${name}` }) })}
              />
            )}
          </li>
        ))}
      </ul>
      {devices.length > 2 && (
        <div className={settings.signOut}>
          <ConfirmButton
            label="Odjavi sve ostale"
            confirmLabel="Stvarno odjavi sve ostale?"
            hint="Ovaj uređaj ostaje prijavljen"
            disabled={pending}
            onConfirm={() => run(() => signOutDevices(null), { onSuccess: () => showToast({ message: "Ostali uređaji su odjavljeni." }) })}
          />
        </div>
      )}
    </>
  );
}
