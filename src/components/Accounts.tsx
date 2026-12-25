"use client";

import { useState } from "react";
import { createAccount, renewInvite, revokeAccess } from "@/actions/accounts";
import type { Account, ActionResult } from "@/lib/types";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";
import styles from "./ui.module.css";

/** Vidi ga samo vlasnik aplikacije. */
export function Accounts({ accounts }: { accounts: Account[] }) {
  const { user, showToast } = useApp();
  const { pending, run } = useAction();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [invite, setInvite] = useState<{ name: string; code: string } | null>(null);
  const others = accounts.filter((account) => account.id !== user.id);

  const showCode = (forName: string) => ({ code }: ActionResult) => {
    if (code) setInvite({ name: forName, code });
  };

  return (
    <>
      {others.length > 0 && (
        <ul className={styles.list}>
          {others.map((account) => (
            <li key={account.id} className={`${styles.item} ${styles.archived}`}>
              <div>
                <p>{account.name}</p>
                <p className={styles.meta}>
                  {account.hasPassword ? "Ima pristup" : account.hasInvite ? "Čeka da upiše kod" : "Nema pristup"}
                  {account.hasPassword && account.hasInvite && " · novi kod čeka"}
                </p>
              </div>
              <div className={styles.buttonRow}>
                <button
                  type="button"
                  className="button secondary"
                  title="Za prvu prijavu ili zaboravljenu lozinku"
                  disabled={pending}
                  onClick={() => run(() => renewInvite(account.id), { onSuccess: showCode(account.name) })}
                >
                  Novi kod
                </button>
                {(account.hasPassword || account.hasInvite) && (
                  <ConfirmButton
                    label="Ukini pristup"
                    confirmLabel="Stvarno ukini?"
                    hint="Odjavljuje nalog svuda, a podaci ostaju"
                    disabled={pending}
                    onConfirm={() =>
                      run(() => revokeAccess(account.id), {
                        onSuccess: () => {
                          setInvite(null);
                          showToast({ message: `Pristup je ukinut: ${account.name}` });
                        },
                      })
                    }
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          const added = name.trim();
          run(() => createAccount(name), {
            onError: setError,
            onSuccess: (result) => {
              showCode(added)(result);
              setName("");
            },
          });
        }}
      >
        <div className={styles.inlineForm}>
          <input
            className={styles.input}
            aria-label="Ime za novi nalog"
            aria-describedby="account-error"
            aria-invalid={error ? true : undefined}
            placeholder={others.length === 0 ? "Marko" : "Ime"}
            value={name}
            maxLength={40}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" className="button secondary" disabled={pending}>
            Dodaj nalog
          </button>
        </div>
        <p id="account-error" role="alert" className={styles.error}>
          {error}
        </p>
      </form>
      <div role="status">
        {invite && (
          <div className={styles.invite}>
            <p>
              Kod za nalog <strong>{invite.name}</strong>:
            </p>
            <output>{invite.code}</output>
            <p className={styles.muted}>
              Na prijavi treba izabrati ime „{invite.name}“, upisati ovaj kod i izabrati lozinku. Važi 7 dana, i to za
              jednu upotrebu. Zapiši ga sada, jer se više neće prikazati.
            </p>
          </div>
        )}
      </div>
    </>
  );
}
