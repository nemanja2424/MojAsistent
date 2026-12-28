import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./chat.module.css";
import { useHold } from "./useHold";

/** Dodir otvara nov chat, a zadržan prozor za nov kanal, kad su kanali uključeni. */
export function NewChatLink({ className, onNew, onNewChannel, children }: { className: string; onNew: () => void; onNewChannel: (() => void) | null; children: ReactNode }) {
  const hold = useHold(onNew, onNewChannel);
  return (
    <Link href="/agent?nov" className={`${className} ${styles.holdable}`} aria-label="Novi chat" title={onNewChannel ? "Novi chat. Zadrži za nov kanal." : "Novi chat"} draggable={false} {...hold}>
      {children}
    </Link>
  );
}
