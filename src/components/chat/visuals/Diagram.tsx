"use client";

import { Maximize2 } from "lucide-react";
import mermaid from "mermaid";
import { useEffect, useId, useRef, useState } from "react";
import { Viewer } from "../Viewer";
import styles from "./visuals.module.css";

/** Grane mape uma: tamne podloge iz istih boja kao serije grafikona, da se na njima čita svetao tekst. */
const MIND_COLORS = Object.fromEntries(
  ["#4a3b10", "#17395c", "#59290f", "#0e4431", "#3a3560", "#56213a", "#4a3b10", "#17395c", "#59290f", "#0e4431", "#3a3560", "#56213a"].flatMap(
    (color, index) => [[`cScale${index}`, color], [`cScaleLabel${index}`, "#f5efe2"], [`cScaleInv${index}`, "#7d6f45"]],
  ),
);

mermaid.initialize({
  startOnLoad: false,
  securityLevel: "stricter", // tekst dijagrama piše model, pa u njemu nema skripti ni tuđih adresa
  theme: "base",
  themeVariables: {
    darkMode: true,
    background: "#111111",
    primaryColor: "#1d1a13",
    primaryTextColor: "#f5efe2",
    primaryBorderColor: "#d4af37",
    secondaryColor: "#2e2712",
    tertiaryColor: "#111111",
    lineColor: "#b7b1a5",
    textColor: "#f5efe2",
    edgeLabelBackground: "#111111",
    clusterBkg: "#151515",
    clusterBorder: "#40392a",
    titleColor: "#f5efe2",
    // sequence
    actorBkg: "#1d1a13",
    actorBorder: "#d4af37",
    actorTextColor: "#f5efe2",
    actorLineColor: "#7d6f45",
    signalColor: "#b7b1a5",
    signalTextColor: "#f5efe2",
    noteBkgColor: "#2e2712",
    noteTextColor: "#f5efe2",
    noteBorderColor: "#7d6f45",
    labelBoxBkgColor: "#1d1a13",
    labelBoxBorderColor: "#7d6f45",
    labelTextColor: "#f5efe2",
    loopTextColor: "#f5efe2",
    activationBkgColor: "#2e2712",
    activationBorderColor: "#d4af37",
    // ER
    rowOdd: "#111111",
    rowEven: "#1d1a13",
    ...MIND_COLORS,
  },
});

type Drawn = { svg: string; width: number; height: number };

/** `failed` se prikazuje kad dijagram ne može da se nacrta. */
export function Diagram({ code, failed }: { code: string; failed: React.ReactNode }) {
  const id = `dijagram-${useId().replace(/\W/g, "")}`;
  const box = useRef<HTMLElement>(null);
  const [result, setResult] = useState<{ code: string; drawn: Drawn | null } | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    const draw = async (): Promise<Drawn | null> => {
      const { clientWidth } = box.current!;
      try {
        await document.fonts.ready; // širina natpisa se meri fontom aplikacije
        const { fontFamily } = getComputedStyle(document.body);
        return await mermaid.render(id, code, { config: { fontFamily }, availableWidth: clientWidth });
      } catch (error) {
        console.warn("Dijagram:", error);
        return null;
      }
    };
    void draw().then((drawn) => {
      if (isCurrent) setResult({ code, drawn });
    });
    return () => {
      isCurrent = false;
    };
  }, [id, code]);

  const current = result?.code === code ? result : null;
  if (current && !current.drawn) return failed;
  return (
    <figure ref={box} className={styles.diagram}>
      {current?.drawn ? (
        <>
          {/* Mermaid pravi SVG bez skripti („stricter“). */}
          <button type="button" aria-haspopup="dialog" aria-label="Otvori dijagram preko celog ekrana" onClick={() => setIsOpen(true)}>
            <span className={styles.preview} dangerouslySetInnerHTML={{ __html: current.drawn.svg }} />
            <Maximize2 size={18} aria-hidden="true" />
          </button>
          {isOpen && (
            <Viewer label="Dijagram" width={current.drawn.width} height={current.drawn.height} onClose={() => setIsOpen(false)}>
              <div className={styles.drawn} dangerouslySetInnerHTML={{ __html: current.drawn.svg }} />
            </Viewer>
          )}
        </>
      ) : (
        <p className={styles.drawing}>Crtam prikaz…</p>
      )}
    </figure>
  );
}
