import { splitMatches } from "@/lib/search-match";
import styles from "./search.module.css";

/** Tekst u kome su istaknute reči koje se traže. */
export function Marked({ text, words }: { text: string; words: string[] }) {
  if (words.length === 0) return <>{text}</>;
  return splitMatches(text, words).map(({ text: part, isMatch }, index) =>
    isMatch ? (
      <mark key={index} className={styles.mark}>
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
