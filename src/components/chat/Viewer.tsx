import { X, ZoomIn, ZoomOut } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import ui from "../ui.module.css";
import styles from "./viewer.module.css";

const MAX_ZOOM = 4;
const distance = ({ 0: a, 1: b }: React.TouchList) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

/** Ceo ekran: pomera se prstom, a uveličava sa dva prsta ili dugmadima. */
export function Viewer({
  label,
  width,
  height,
  onClose,
  children,
}: {
  label: string;
  /** Prava veličina onoga što se gleda. */
  width: number;
  height: number;
  onClose: () => void;
  /** Slika ili crtež, preko celog prostora koji dobije. */
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const lastZoom = useRef(0);
  const [zoom, setZoom] = useState(0);
  const [minZoom, setMinZoom] = useState(0);

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    const { clientWidth, clientHeight } = stage.current!;
    const fit = Math.min(clientWidth / width, clientHeight / height, 1.5);
    setMinZoom(fit);
    setZoom(fit);
    return () => element.close();
  }, [width, height]);

  // Sredina ekrana ostaje na istom mestu slike.
  useLayoutEffect(() => {
    const element = stage.current!;
    const ratio = lastZoom.current ? zoom / lastZoom.current : 1;
    lastZoom.current = zoom;
    if (ratio === 1) return;
    const [x, y] = [element.clientWidth / 2, element.clientHeight / 2];
    element.scrollTo((element.scrollLeft + x) * ratio - x, (element.scrollTop + y) * ratio - y);
  }, [zoom]);

  const change = (next: number) => setZoom(Math.min(MAX_ZOOM, Math.max(minZoom, next)));

  return (
    <dialog
      ref={dialog}
      className={styles.viewer}
      aria-label={label}
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
    >
      <div className={styles.viewerBar}>
        <button type="button" className={ui.iconButton} aria-label="Umanji" title="Umanji" disabled={zoom <= minZoom} onClick={() => change(zoom / 1.4)}>
          <ZoomOut size={22} aria-hidden="true" />
        </button>
        <button type="button" className={ui.iconButton} aria-label="Uvećaj" title="Uvećaj" disabled={zoom >= MAX_ZOOM} onClick={() => change(zoom * 1.4)}>
          <ZoomIn size={22} aria-hidden="true" />
        </button>
        <button type="button" className={ui.iconButton} aria-label="Zatvori" title="Zatvori" onClick={() => dialog.current?.close()}>
          <X size={24} aria-hidden="true" />
        </button>
      </div>
      <div
        ref={stage}
        className={styles.stage}
        onTouchStart={({ touches }) => {
          pinch.current = touches.length === 2 ? { distance: distance(touches), zoom } : null;
        }}
        onTouchMove={({ touches }) => {
          if (pinch.current && touches.length === 2) change((pinch.current.zoom * distance(touches)) / pinch.current.distance);
        }}
        onTouchEnd={() => {
          pinch.current = null;
        }}
      >
        <div style={{ width: width * zoom, height: height * zoom }}>{children}</div>
      </div>
    </dialog>
  );
}
