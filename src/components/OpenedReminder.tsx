"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Item, Reminder } from "@/lib/types";
import { ItemSheet } from "./ItemSheet";
import { ReminderSheet } from "./ReminderSheet";

/** Prozor otvoren dodirom na obaveštenje, preko adrese strane. */
export function OpenedReminder({ opened }: { opened: { item: Item } | { reminder: Reminder } }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(true);
  if (!isOpen) return null;
  const close = () => {
    setIsOpen(false);
    // Bez ovoga bi se prozor ponovo otvorio pri povratku na stranu.
    router.replace("/podsetnici", { scroll: false });
  };
  return "item" in opened ? <ItemSheet item={opened.item} onClose={close} /> : <ReminderSheet reminder={opened.reminder} onClose={close} />;
}
