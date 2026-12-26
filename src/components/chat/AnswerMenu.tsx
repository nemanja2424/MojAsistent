"use client";

import { Ellipsis, Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/lib/types";
import ui from "../ui.module.css";
import { AnswerInfoSheet } from "./AnswerInfoSheet";
import styles from "./chat.module.css";

/** Tri tačke ispod odgovora. Meni se zatvara dodirom pored njega ili tasterom Esc. */
export function AnswerMenu({ message }: { message: ChatMessage }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={wrapper} className={styles.menuWrapper}>
      <button
        ref={button}
        type="button"
        className={ui.iconButton}
        aria-label="Još opcija"
        title="Još opcija"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <Ellipsis size={18} aria-hidden="true" />
      </button>
      {isOpen && (
        <div className={styles.menu}>
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              setIsInfoOpen(true);
            }}
          >
            <Info size={18} aria-hidden="true" />
            Info
          </button>
        </div>
      )}
      {isInfoOpen && <AnswerInfoSheet message={message} onClose={() => setIsInfoOpen(false)} />}
    </div>
  );
}
