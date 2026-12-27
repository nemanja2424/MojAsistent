"use client";

import { FolderInput, Info } from "lucide-react";
import { useState } from "react";
import type { ChatMessage } from "@/lib/types";
import ui from "../ui.module.css";
import { AnswerInfoSheet } from "./AnswerInfoSheet";
import { PopMenu } from "./PopMenu";

/** Tri tačke ispod odgovora. `onMove` je null kad odgovor nema gde da se premesti. */
export function AnswerMenu({ message, onMove }: { message: ChatMessage; onMove: (() => void) | null }) {
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  return (
    <>
      <PopMenu className={ui.iconButton} items={[...(onMove ? [{ name: "Premesti u kanal", Icon: FolderInput, onSelect: onMove }] : []), { name: "Info", Icon: Info, onSelect: () => setIsInfoOpen(true) }]} />
      {isInfoOpen && <AnswerInfoSheet message={message} onClose={() => setIsInfoOpen(false)} />}
    </>
  );
}
