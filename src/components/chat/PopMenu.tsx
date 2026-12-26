"use client";

import { Ellipsis, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "./chat.module.css";

type Item = { name: string; Icon: LucideIcon; onSelect: () => void };

/** Tri tačke sa menijem iznad njih. Gasi se dodirom pored njega ili tasterom Esc. */
export function PopMenu({
  items,
  className,
  iconSize = 18,
  align = "left",
}: {
  items: Item[];
  /** Izgled dugmeta */
  className: string;
  iconSize?: number;
  /** Uz koju ivicu dugmeta stoji meni. */
  align?: "left" | "right";
}) {
  const [isOpen, setIsOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); // da Esc ne zatvori i prozor u kome je meni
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
        className={className}
        aria-label="Još opcija"
        title="Još opcija"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <Ellipsis size={iconSize} aria-hidden="true" />
      </button>
      {isOpen && (
        <div className={styles.menu} data-align={align}>
          {items.map(({ name, Icon, onSelect }) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                setIsOpen(false);
                onSelect();
              }}
            >
              <Icon size={18} aria-hidden="true" />
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
