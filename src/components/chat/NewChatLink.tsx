import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./chat.module.css";
import { useHold } from "./useHold";

/** Dodir otvara nov chat, a zadržan prozor za nov kanal. */
export function NewChatLink({ className, onNew, onNewChannel, children }: { className: string; onNew: () => void; onNewChannel: () => void; children: ReactNode }) {
  const hold = useHold(onNew, onNewChannel);
  return (
    <Link href="/agent?nov" className={`${className} ${styles.holdable}`} aria-label="Novi chat" title="Novi chat. Zadrži za nov kanal." draggable={false} {...hold}>
      {children}
    </Link>
  );
}
