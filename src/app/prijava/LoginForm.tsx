"use client";

import { useActionState, useState } from "react";
import type { Account } from "@/lib/types";
import { acceptInvite, login, setPassword } from "./actions";
import styles from "./prijava.module.css";

type Mode = "login" | "invite" | "setup";

const ACTIONS = { login, invite: acceptInvite, setup: setPassword };

const modeOf = (account: Account): Mode => (account.hasPassword ? "login" : account.hasInvite ? "invite" : "setup");

export function LoginForm({ accounts, lastUserId }: { accounts: Account[]; lastUserId: string | null }) {
  const [selected, setSelected] = useState<Account | null>(
    accounts.find((account) => account.id === lastUserId) ?? (accounts.length === 1 ? accounts[0] : null),
  );
  const [hasCode, setHasCode] = useState(false);
  const mode = selected && (hasCode ? "invite" : modeOf(selected));

  return (
    <>
      <fieldset className={styles.accounts}>
        <legend>Ko se prijavljuje?</legend>
        {accounts.map((account) => (
          <label key={account.id}>
            <input
              type="radio"
              name="account"
              checked={account.id === selected?.id}
              onChange={() => {
                setSelected(account);
                setHasCode(false);
              }}
            />
            <span className={styles.account}>
              <span className={styles.avatar} aria-hidden="true">
                {account.name.charAt(0).toUpperCase()}
              </span>
              {account.name}
            </span>
          </label>
        ))}
      </fieldset>
      {selected && mode && (
        <PasswordForm
          key={`${selected.id}-${mode}`}
          account={selected}
          mode={mode}
          onUseCode={selected.hasPassword && selected.hasInvite && !hasCode ? () => setHasCode(true) : undefined}
        />
      )}
    </>
  );
}

function PasswordForm({ account, mode, onUseCode }: { account: Account; mode: Mode; onUseCode?: () => void }) {
  const [state, action, pending] = useActionState(ACTIONS[mode], undefined);
  const [visible, setVisible] = useState(false);
  const isNew = mode !== "login";
  const shared = {
    required: true,
    "aria-invalid": state?.error ? true : undefined,
    "aria-describedby": state?.error ? "login-error" : undefined,
  };
  const field = {
    ...shared,
    type: visible ? "text" : "password",
    autoComplete: isNew ? "new-password" : "current-password",
    minLength: isNew ? 8 : undefined,
    maxLength: 200,
  };

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="user" value={account.id} />
      {/* Po ovome pregledač zna čija je sačuvana lozinka. */}
      <input className={styles.username} type="text" autoComplete="username" value={account.name} readOnly tabIndex={-1} aria-hidden="true" />
      {mode === "setup" && <p className={styles.hint}>Izaberi lozinku kojom ćeš se prijavljivati.</p>}
      {mode === "invite" && (
        <div className={styles.field}>
          <label htmlFor="code">Kod koji si dobio</label>
          <input
            id="code"
            name="code"
            type="text"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            placeholder="ABCDE-23456"
            autoFocus
            {...shared}
          />
        </div>
      )}
      <div className={styles.field}>
        <label htmlFor="password">{isNew ? "Nova lozinka" : "Lozinka"}</label>
        <input id="password" name="password" autoFocus={mode !== "invite"} {...field} />
        {isNew && <p className={styles.hint}>Najmanje 8 znakova.</p>}
      </div>
      {isNew && (
        <div className={styles.field}>
          <label htmlFor="repeat">Ponovi lozinku</label>
          <input id="repeat" name="repeat" {...field} />
        </div>
      )}
      <label className={styles.show}>
        <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
        Prikaži lozinku
      </label>
      <p id="login-error" role="alert" className={styles.error}>
        {state?.error}
      </p>
      <button type="submit" className="button" disabled={pending}>
        {pending ? "Sačekaj…" : isNew ? "Sačuvaj i uđi" : "Prijavi se"}
      </button>
      {onUseCode && (
        <button type="button" className={styles.link} onClick={onUseCode}>
          Imam kod za novu lozinku
        </button>
      )}
    </form>
  );
}
