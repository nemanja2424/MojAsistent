"use client";

import { Maximize2 } from "lucide-react";
import mermaid from "mermaid";
import { useEffect, useId, useRef, useState } from "react";
import { Viewer } from "../Viewer";
import styles from "./visuals.module.css";

/** Grane mape uma: podloge iz istih boja kao serije grafikona, da se na njima čita tekst te teme. */
const MIND_COLORS = {
  dark: ["#4a3b10", "#17395c", "#59290f", "#0e4431", "#3a3560", "#56213a"],
  light: ["#f0dfa8", "#cfe1f7", "#f8d5c6", "#c6e9da", "#dedaf8", "#f7d3e0"],
};

/** Mermaid ne čita CSS promenljive, pa dobija njihove trenutne vrednosti. */
function applyTheme() {
  const style = getComputedStyle(document.documentElement);
  const [surface, raised, text, muted, primary, selected, soft, strong] = [
    "surface", "raised", "text", "text-muted", "primary", "selected", "border-soft", "border-strong",
  ].map((name) => style.getPropertyValue(`--${name}`).trim());
  const isDark = style.colorScheme !== "light";
  const mind = MIND_COLORS[isDark ? "dark" : "light"];
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "stricter", // tekst dijagrama piše model, pa u njemu nema skripti ni tuđih adresa
    theme: "base",
    themeVariables: {
      darkMode: isDark,
      background: surface,
      primaryColor: raised,
      primaryTextColor: text,
      primaryBorderColor: primary,
      secondaryColor: selected,
      tertiaryColor: surface,
      lineColor: muted,
      textColor: text,
      edgeLabelBackground: surface,
      clusterBkg: isDark ? "#151515" : "#fbf8f1",
      clusterBorder: soft,
      titleColor: text,
      // sequence
      actorBkg: raised,
      actorBorder: primary,
      actorTextColor: text,
      actorLineColor: strong,
      signalColor: muted,
      signalTextColor: text,
      noteBkgColor: selected,
      noteTextColor: text,
      noteBorderColor: strong,
      labelBoxBkgColor: raised,
      labelBoxBorderColor: strong,
      labelTextColor: text,
      loopTextColor: text,
      activationBkgColor: selected,
      activationBorderColor: primary,
      // ER
      rowOdd: surface,
      rowEven: raised,
      ...Object.fromEntries(
        [...mind, ...mind].flatMap((color, index) => [[`cScale${index}`, color], [`cScaleLabel${index}`, text], [`cScaleInv${index}`, strong]]),
      ),
    },
  });
}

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
        applyTheme();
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
