"use client";

import dynamic from "next/dynamic";
import { Component, memo } from "react";
import { parseVisual, splitAnswer, type Visual as VisualData, type VisualKind } from "@/lib/visuals";
import { Markdown } from "../Markdown";
import { Dashboard } from "./Dashboard";
import { MatrixCard } from "./MatrixCard";
import { BoardCard, GanttCard, GoalsCard, TimelineCard } from "./plans";
import styles from "./visuals.module.css";

const Drawing = ({ label = "Crtam prikaz…" }: { label?: string }) => <p className={styles.drawing}>{label}</p>;

// Biblioteke za crtanje su velike, pa se učitavaju tek kad u odgovoru ima šta da se nacrta.
const ChartCard = dynamic(() => import("./ChartCard").then((module) => module.ChartCard), { ssr: false, loading: () => <Drawing /> });
const Diagram = dynamic(() => import("./Diagram").then((module) => module.Diagram), { ssr: false, loading: () => <Drawing /> });

/** Umesto prikaza koji ne može da se nacrta ostaju podaci iz njega. */
function Failed({ code, message = "Ovaj prikaz nije uspeo." }: { code: string; message?: string }) {
  return (
    <div className={styles.failed}>
      <p>{message}</p>
      {code.trim() && (
        <details>
          <summary>Podaci</summary>
          <pre tabIndex={0}>{code}</pre>
        </details>
      )}
    </div>
  );
}

/** Greška u jednom prikazu ne sme da sruši ceo razgovor. */
class Guard extends Component<{ code: string; children: React.ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false };
  static getDerivedStateFromError = () => ({ hasFailed: true });
  render() {
    return this.state.hasFailed ? <Failed code={this.props.code} /> : this.props.children;
  }
}

function Shown({ visual }: { visual: VisualData }) {
  switch (visual.type) {
    case "swot":
    case "eisenhower":
    case "canvas":
      return <MatrixCard matrix={visual} />;
    case "goals":
      return <GoalsCard goals={visual} />;
    case "board":
      return <BoardCard board={visual} />;
    case "timeline":
      return <TimelineCard timeline={visual} />;
    case "gantt":
      return <GanttCard gantt={visual} />;
    case "kpi":
      return (
        <Dashboard kpi={visual}>
          {visual.charts?.map((chart, index) => <ChartCard key={index} chart={chart} />)}
        </Dashboard>
      );
    default:
      return <ChartCard chart={visual} />;
  }
}

type VisualProps = { kind: VisualKind; code: string; isClosed: boolean; isLive: boolean };

const Visual = memo(function Visual({ kind, code, isClosed, isLive }: VisualProps) {
  if (isLive && !isClosed) return <Drawing />;
  // Dok odgovor traje, server još može da ispravi blok.
  const failed = isLive ? (
    <Drawing label="Popravljam prikaz…" />
  ) : (
    <Failed code={code} message={isClosed ? undefined : "Ovaj prikaz nije završen."} />
  );
  if (kind === "mermaid") {
    return (
      <Guard code={code}>
        <Diagram code={code} failed={failed} />
      </Guard>
    );
  }
  const result = parseVisual(code);
  if ("error" in result) return failed;
  return (
    <Guard code={code}>
      <Shown visual={result.visual} />
    </Guard>
  );
});

/** Rajkin odgovor: tekst i prikazi, redom kojim ih je napisala. */
export const Answer = memo(function Answer({ text, isLive = false }: { text: string; isLive?: boolean }) {
  return (
    <div className={styles.answer}>
      {splitAnswer(text).map((piece, index) => {
        if (piece.kind !== "text") {
          // Nedovršen blok se menja sa svakim delom odgovora, a prikaz „Crtam“ ne zavisi od njega.
          const code = isLive && !piece.isClosed ? "" : piece.code;
          return <Visual key={index} kind={piece.kind} code={code} isClosed={piece.isClosed} isLive={isLive} />;
        }
        return piece.text.trim() ? <Markdown key={index} text={piece.text} /> : null;
      })}
    </div>
  );
});
