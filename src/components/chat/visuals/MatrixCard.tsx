import {
  Boxes, CalendarClock, Coins, Gem, Handshake, HeartHandshake, Lightbulb, ListChecks, ShieldAlert, ThumbsUp, Trash2, TriangleAlert, Truck,
  UserRoundCheck, Users, Wallet, Zap, type LucideIcon,
} from "lucide-react";
import { getParts, type Matrix } from "@/lib/visuals";
import { RefText } from "../PlannerRefs";
import styles from "./visuals.module.css";

const ICONS: Record<string, LucideIcon> = {
  strengths: ThumbsUp, weaknesses: TriangleAlert, opportunities: Lightbulb, threats: ShieldAlert,
  do: Zap, schedule: CalendarClock, delegate: UserRoundCheck, drop: Trash2,
  partners: Handshake, activities: ListChecks, resources: Boxes, value: Gem, relationships: HeartHandshake, channels: Truck, segments: Users,
  costs: Wallet, revenue: Coins,
};

/** SWOT, Eisenhower i Business Model Canvas: isti prikaz, a razlikuju se samo polja. */
export function MatrixCard({ matrix }: { matrix: Matrix }) {
  return (
    <figure className={styles.card}>
      <figcaption className={styles.title}>{matrix.title}</figcaption>
      <div className={styles.matrix} data-type={matrix.type}>
        {getParts(matrix).map(({ key, title, hint, points }) => {
          const Icon = ICONS[key];
          return (
            <section key={key} data-part={key}>
              <h4>
                <Icon size={18} aria-hidden="true" />
                {title}
              </h4>
              {hint && <p>{hint}</p>}
              {points.length > 0 ? (
                <ul>
                  {points.map((point, index) => (
                    <li key={index}>
                      <RefText text={point} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Prazno</p>
              )}
            </section>
          );
        })}
      </div>
    </figure>
  );
}
