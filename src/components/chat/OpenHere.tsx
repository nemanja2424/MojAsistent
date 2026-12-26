"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createContext, useContext } from "react";
import { readAppLink, type ChatPlace } from "@/lib/app-guide";

/** Otvara prozor preko razgovora. `text` je ono što se unapred upiše, npr. nova obaveza. */
type Open = (place: ChatPlace, text: string) => void;
export const OpenHere = createContext<Open | null>(null);

/** Strane koje umeju da vrate na chat iz kog su otvorene. */
const KNOWS_CHAT = ["/podesavanja/rajka", "/agent/pomoc"];

/** Link iz odgovora koji otvara stranu, opciju ili prozor u aplikaciji. Izmišljena adresa ostaje običan tekst. */
export function AppLink({ href, children }: { href: string; children?: React.ReactNode }) {
  const chatId = useSearchParams().get("chat");
  const open = useContext(OpenHere);
  const link = readAppLink(href);
  if (!link) return <>{children}</>;
  if ("place" in link) {
    if (!open) return <>{children}</>;
    return (
      <a
        href={href}
        aria-haspopup="dialog"
        onClick={(event) => {
          event.preventDefault();
          open(link.place, link.text);
        }}
      >
        {children}
      </a>
    );
  }
  const query = new URLSearchParams(link.query);
  if (chatId && KNOWS_CHAT.includes(link.path)) query.set("chat", chatId);
  return <Link href={`${link.path}${query.size > 0 ? `?${query}` : ""}${link.option ? `#${link.option}` : ""}`}>{children}</Link>;
}
