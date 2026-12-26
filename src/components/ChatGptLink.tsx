import { Link2 } from "lucide-react";
import Link from "next/link";
import styles from "./settings.module.css";

/** Isto dugme u izboru modela i u Podešavanjima. */
export function ChatGptLink({ isConnected }: { isConnected: boolean }) {
  return (
    <Link href="/podesavanja/chatgpt" className={`button secondary ${styles.wide}`}>
      <Link2 size={20} aria-hidden="true" />
      {isConnected ? "ChatGPT veza" : "Poveži ChatGPT"}
    </Link>
  );
}
