"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { Item } from "@/lib/types";
import { useBulk } from "./Bulk";
import { ItemRow } from "./ItemRow";
import styles from "./ui.module.css";

const count = (amount: number) =>
  `Još ${amount} ${amount % 10 === 1 && amount % 100 !== 11 ? "termin" : "termina"}`;

/** Ostali termini iste obaveze, sklopljeni ispod prvog. */
export function MoreItems({ items }: { items: Item[] }) {
  const [open, setOpen] = useState(false);
  const bulk = useBulk();
  // Dok traje izbor vidi se sve što „Izaberi grupu“ označava. Stalne obaveze ono ne označava.
  const isOpen = open || Boolean(bulk?.isActive && !items[0].series);
  return (
    <>
      <li className={styles.item}>
        <button type="button" className={styles.moreButton} aria-expanded={isOpen} onClick={() => setOpen(!open)}>
          <ChevronDown size={18} aria-hidden="true" />
          {count(items.length)}
        </button>
      </li>
      {isOpen && items.map((item) => <ItemRow key={item.id} item={item} showDate isSelectable />)}
    </>
  );
}
