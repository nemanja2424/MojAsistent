import { Globe } from "lucide-react";
import { siteName, type Source } from "@/lib/sources";
import styles from "./chat.module.css";

/** Strane na koje se odgovor poziva. */
export function Sources({ sources }: { sources: Source[] }) {
  if (sources.length === 0) return null;
  return (
    <ul className={styles.sources} aria-label="Izvori">
      {sources.map(({ url, title }) => (
        <li key={url}>
          <a href={url} target="_blank" rel="noreferrer" title={title}>
            <Globe size={14} aria-hidden="true" />
            <span>{siteName(url)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
