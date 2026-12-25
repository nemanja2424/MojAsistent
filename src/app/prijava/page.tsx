import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLastUserId, getUser } from "@/lib/session";
import { getAccounts } from "@/lib/users";
import { LoginForm } from "./LoginForm";
import styles from "./prijava.module.css";

export const metadata: Metadata = { title: "Prijava" };

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  const [accounts, lastUserId] = await Promise.all([getAccounts(), getLastUserId()]);
  // Nalog bez lozinke i bez koda nema kako da uđe, osim vlasnika, koji tada bira novu lozinku.
  const available = accounts.filter((account) => account.hasPassword || account.hasInvite || account.isAdmin);

  return (
    <main className={styles.page}>
      <div className={styles.brand}>
        <svg viewBox="0 0 512 512" aria-hidden="true">
          <path
            d="M144 264l80 80 144-168"
            fill="none"
            stroke="currentColor"
            strokeWidth="56"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <h1>MojAsistent</h1>
      </div>
      <LoginForm accounts={available} lastUserId={lastUserId} />
    </main>
  );
}
