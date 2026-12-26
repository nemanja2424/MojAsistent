import { Lightbulb, ShieldAlert, ThumbsUp, TriangleAlert } from "lucide-react";
import { SWOT_PARTS, type Swot } from "@/lib/visuals";
import styles from "./visuals.module.css";

const ICONS = { strengths: ThumbsUp, weaknesses: TriangleAlert, opportunities: Lightbulb, threats: ShieldAlert };

export function SwotMatrix({ swot }: { swot: Swot }) {
  return (
    <figure className={styles.card}>
      <figcaption className={styles.title}>{swot.title}</figcaption>
      <div className={styles.matrix}>
        {SWOT_PARTS.map(({ key, title }) => {
          const Icon = ICONS[key];
          return (
            <section key={key} data-part={key}>
              <h4>
                <Icon size={18} aria-hidden="true" />
                {title}
              </h4>
              <ul>
                {swot[key].map((point, index) => (
                  <li key={index}>{point}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </figure>
  );
}
