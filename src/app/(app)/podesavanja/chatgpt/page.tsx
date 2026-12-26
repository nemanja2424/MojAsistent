import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Disconnect, PasteAddress } from "@/components/ChatGptForms";
import { PageHeader } from "@/components/PageHeader";
import settings from "@/components/settings.module.css";
import styles from "@/components/ui.module.css";
import { getChatGptModels, getChatGptStatus } from "@/lib/chatgpt";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "ChatGPT" };

const BACK = { href: "/podesavanja/rajka", label: "Rajka" };

export default async function ChatGptPage({ searchParams }: { searchParams: Promise<{ greska?: string | string[] }> }) {
  const user = await requireSession();
  if (!user.isAdmin) redirect(BACK.href);
  const [{ isConnected, email }, { greska }, host] = await Promise.all([
    getChatGptStatus(), searchParams, headers().then((list) => list.get("host") ?? ""),
  ]);
  const isThisComputer = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);

  if (isConnected) {
    const { list, error } = await getChatGptModels();
    return (
      <>
        <PageHeader title="ChatGPT" subtitle={email ? `Povezan: ${email}` : "Povezan"} back={BACK} />
        <section className={settings.panel}>
          <p>Kad u chatu izabereš neki od ovih modela, pitanja troše ChatGPT pretplatu. Važi za sve naloge u aplikaciji.</p>
          {error ? (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          ) : (
            <ul>
              {list.map(({ id, name }) => (
                <li key={id}>{name}</li>
              ))}
            </ul>
          )}
          <Link href="/agent" className={`button ${settings.wide}`}>
            Otvori Rajku
          </Link>
          <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer" className={`button secondary ${settings.wide}`}>
            Potrošnja i granica
            <ExternalLink size={18} aria-hidden="true" />
          </a>
          <Disconnect />
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader title="ChatGPT" subtitle="Nije povezan" back={BACK} />
      {typeof greska === "string" && (
        <p role="alert" className={styles.error}>
          {greska}
        </p>
      )}
      <section className={settings.panel}>
        <p>Rajka može da koristi modele iz ChatGPT pretplate. Lozinku upisuješ samo na strani OpenAI-ja.</p>
        <ol>
          <li>Prijavi se na ChatGPT i dozvoli korišćenje pretplate.</li>
          {isThisComputer ? (
            <li>Posle toga se sam vraćaš ovde, i modeli su u izboru.</li>
          ) : (
            <>
              <li>Na kraju će pisati da strana ne može da se otvori. To je u redu.</li>
              <li>Kopiraj celu adresu te strane, vrati se ovde i nalepi je ispod.</li>
            </>
          )}
        </ol>
        {/* Nova kartica, da ova strana ostane otvorena za povratak. */}
        <form action="/api/chatgpt/prijava" method="post" target="_blank">
          <button type="submit" className={`button ${settings.wide}`}>
            {email ? `Nastavi kao ${email}` : "Prijavi se na ChatGPT"}
          </button>
          {email && (
            <button type="submit" name="nalog" value="drugi" className={`button secondary ${settings.wide}`}>
              Poveži drugi nalog
            </button>
          )}
        </form>
        {!isThisComputer && <PasteAddress />}
      </section>
    </>
  );
}
