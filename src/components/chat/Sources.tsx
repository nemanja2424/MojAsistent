import { Globe } from "lucide-react";
import { siteName, type Source } from "@/lib/sources";
import styles from "./chat.module.css";

/** Strane na koje se odgovor poziva. */
export function Sources({ sources }: { sources: Source[] }) {
  if (sources.length === 0) return null;
  const sites = sources.map(({ url }) => siteName(url));
  return (
    <ul className={styles.sources} aria-label="Izvori">
      {sources.map(({ url, title }, index) => (
        <li key={url}>
          <a href={url} target="_blank" rel="noreferrer" title={title}>
            <Globe size={14} aria-hidden="true" />
            {/* Više strana sa istog sajta se razlikuje po naslovu. */}
            <span>{sites.filter((site) => site === sites[index]).length > 1 ? title : sites[index]}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
