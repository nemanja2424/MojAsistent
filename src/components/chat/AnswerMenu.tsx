"use client";

import { Info } from "lucide-react";
import { useState } from "react";
import type { ChatMessage } from "@/lib/types";
import ui from "../ui.module.css";
import { AnswerInfoSheet } from "./AnswerInfoSheet";
import { PopMenu } from "./PopMenu";

/** Tri tačke ispod odgovora. */
export function AnswerMenu({ message }: { message: ChatMessage }) {
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  return (
    <>
      <PopMenu className={ui.iconButton} items={[{ name: "Info", Icon: Info, onSelect: () => setIsInfoOpen(true) }]} />
      {isInfoOpen && <AnswerInfoSheet message={message} onClose={() => setIsInfoOpen(false)} />}
    </>
  );
}
