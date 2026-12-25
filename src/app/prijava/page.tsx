import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isLoggedIn } from "@/lib/session";
import { LoginForm } from "./LoginForm";
import styles from "./prijava.module.css";

export const metadata: Metadata = { title: "Prijava" };

export default async function LoginPage() {
  if (await isLoggedIn()) redirect("/");
  const { rows } = await db().query<{ has_password: boolean }>(
    "SELECT password_hash IS NOT NULL AS has_password FROM settings",
  );
  const isSetup = !rows[0].has_password;

  return (
    <main className={styles.page}>
      <h1>MojAsistent</h1>
      <p className={styles.intro}>
        {isSetup ? "Izaberi lozinku kojom ćeš se prijavljivati." : "Upiši lozinku da nastaviš."}
      </p>
      <LoginForm isSetup={isSetup} />
    </main>
  );
}
