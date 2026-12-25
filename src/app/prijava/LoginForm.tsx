"use client";

import { useActionState, useState } from "react";
import { login, setPassword } from "./actions";
import styles from "./prijava.module.css";

export function LoginForm({ isSetup }: { isSetup: boolean }) {
  const [state, action, pending] = useActionState(isSetup ? setPassword : login, undefined);
  const [visible, setVisible] = useState(false);
  const type = visible ? "text" : "password";
  const autoComplete = isSetup ? "new-password" : "current-password";
  const field = {
    type,
    autoComplete,
    required: true,
    minLength: isSetup ? 8 : undefined,
    maxLength: 200,
    "aria-invalid": state?.error ? true : undefined,
    "aria-describedby": state?.error ? "login-error" : undefined,
  };

  return (
    <form action={action} className={styles.form}>
      <div className={styles.field}>
        <label htmlFor="password">Lozinka</label>
        <input id="password" name="password" autoFocus {...field} />
        {isSetup && <p className={styles.hint}>Najmanje 8 znakova.</p>}
      </div>
      {isSetup && (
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
        {pending ? "Sačekaj…" : isSetup ? "Sačuvaj i uđi" : "Prijavi se"}
      </button>
    </form>
  );
}
