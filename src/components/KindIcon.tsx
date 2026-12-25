import { Scale, Target } from "lucide-react";
import styles from "./ui.module.css";

/** Meta je zadatak, a vaga odluka. Boja prati vrstu: odluka je zlatna. */
export function KindIcon({ kind }: { kind: "task" | "decision" }) {
  const label = kind === "decision" ? "Odluka" : "Zadatak";
  const Icon = kind === "decision" ? Scale : Target;
  return (
    <Icon
      size={15}
      role="img"
      aria-label={label}
      className={kind === "decision" ? styles.kindDecision : undefined}
    />
  );
}
