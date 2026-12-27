import { useEffect, useRef } from "react";
import styles from "./talk.module.css";
import type { TalkState } from "./conversation";

/** Usta za jačinu glasa od 0 (osmeh sa ikonice) do 1. Donja usna se spušta, a gornja malo podiže. */
function mouthAt(level: number): string {
  const [left, right] = [202 + 8 * level, 318 - 8 * level];
  return `M${left} 308Q255 ${360 - 34 * level} ${right} 300Q255 ${360 + 34 * level} ${left} 308Z`;
}

/**
 * Rajka sa ikonice, ali živa: preko nepomičnih očiju i usta stoje ista takva koja mogu da se pomeraju.
 * Mere su iz crteža `public/rajka.svg` razvučenog na 500 × 500. Kad se on zameni, menjaju se i ovde.
 */
export function RajkaFace({ mood, getLevel }: { /** „idle“: miruje van razgovora. */ mood: TalkState | "idle"; getLevel: () => number }) {
  const root = useRef<HTMLDivElement>(null);
  const mouth = useRef<SVGPathElement>(null);

  useEffect(() => {
    const [box, lips] = [root.current!, mouth.current!];
    if (mood !== "speaking") return;
    let frame = 0;
    let shown = 0;
    const follow = () => {
      const level = getLevel();
      // Otvara se brže nego što se zatvara, kao u govoru.
      shown += (level - shown) * (level > shown ? 0.55 : 0.25);
      lips.setAttribute("d", mouthAt(shown));
      box.style.setProperty("--level", shown.toFixed(3));
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => {
      cancelAnimationFrame(frame);
      lips.setAttribute("d", mouthAt(0));
      box.style.setProperty("--level", "0");
    };
  }, [mood, getLevel]);

  return (
    <div ref={root} className={styles.face} data-mood={mood} aria-hidden="true">
      <span className={styles.glow} />
      <span className={styles.waves}>
        <i />
        <i />
        <i />
      </span>
      <span className={styles.beads}>
        <i />
        <i />
        <i />
      </span>
      <div className={styles.head}>
        <div className={styles.drawing} />
        <svg viewBox="0 0 500 500" preserveAspectRatio="none">
          <g className={styles.skin}>
            <ellipse cx="174" cy="185" rx="43" ry="17" />
            <ellipse cx="324" cy="185" rx="43" ry="17" />
            <ellipse cx="175" cy="227" rx="39" ry="24" />
            <ellipse cx="323" cy="228" rx="41" ry="20" />
            <path d="M190 300H266L290 275 334 288V316Q300 344 252 344 205 340 190 312Z" />
          </g>
          <g className={styles.brows}>
            <path d="M140 192Q174 164 207 188" />
            <path d="M291 188Q324 164 357 192" />
          </g>
          <g className={styles.open}>
            <g>
              <path d="M147 232Q160 206 182 212 200 215 204 228" />
              <ellipse className={styles.pupil} cx="186" cy="229" rx="19" ry="16" />
            </g>
            <g>
              <path d="M351 232Q338 206 316 212 298 215 294 228" />
              <ellipse className={styles.pupil} cx="312" cy="229" rx="19" ry="16" />
            </g>
          </g>
          <g className={styles.closed}>
            <path d="M144 234Q176 204 206 234" />
            <path d="M292 234Q324 204 355 234" />
          </g>
          <path d="M301 285Q314 291 322 306" />
          <path ref={mouth} className={styles.mouth} d={mouthAt(0)} />
        </svg>
      </div>
    </div>
  );
}
