"use client";

import { Camera, ChartPie, ChevronRight, Globe, HatGlasses, Lightbulb, MessageCircle, PenLine, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { chatName } from "@/lib/chat-text";
import type { Chat } from "@/lib/types";
import { RajkaFace } from "../talk/RajkaFace";
import ui from "../ui.module.css";
import styles from "./welcome.module.css";

/** Dodir ne šalje ništa: započinje rečenicu u polju i uključi ono što za nju treba. */
export type Tool = { name: string; Icon: LucideIcon; start: string; endings: string[]; needs?: "web" | "visuals" };
const TOOLS: Tool[] = [
  { name: "Napiši", Icon: PenLine, start: "Napiši ", endings: ["mejl", "poruku", "objavu", "molbu"] },
  { name: "Istraži", Icon: Globe, start: "Istraži ", endings: ["cenu", "šta je bolje", "vesti o"], needs: "web" },
  { name: "Nacrtaj", Icon: ChartPie, start: "Nacrtaj ", endings: ["grafikon", "dijagram", "mapu uma"], needs: "visuals" },
  { name: "Smisli", Icon: Lightbulb, start: "Smisli ", endings: ["ime za", "ideju za poklon", "plan za"] },
];

const PLAN_DAY = "Pomozi mi da složim dan: pogledaj šta me danas čeka i predloži redosled.";
const silent = () => 0;

type Props = {
  greeting: string;
  /** Rečenica o danu, ili prazno kad nema šta da se kaže. */
  day: string;
  /** Poslednji chat, za nastavak. */
  last: Chat | null;
  text: string;
  isIncognito: boolean;
  /** Rajka je već dole, u razgovoru glasom. */
  isTalking: boolean;
  /** null kad je nov chat po podešavanjima ionako privatan. */
  privacy: { isPrivate: boolean; onChange: (isPrivate: boolean) => void } | null;
  /** Šta o korisniku ostaje dostupno i u inkognito chatu. */
  seesPlanner: boolean;
  onIncognito: (isOn: boolean) => void;
  onTalk: (from: { x: number; y: number }) => void;
  onTool: (tool: Tool | null) => void;
  /** Upisuje u polje i tu ostavlja kursor. */
  onText: (text: string) => void;
  onSend: (text: string) => void;
  onAddFiles: (files: File[]) => void;
};

/** Ekran za nov chat: Rajka, jedna rečenica o danu, alati i poslednji chat. Sve se skloni čim počne pisanje. */
export function Welcome({ greeting, day, last, text, isIncognito, isTalking, privacy, seesPlanner, onIncognito, onTalk, onTool, onText, onSend, onAddFiles }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const chosen = TOOLS.find(({ start }) => text.trim() === start.trim()) ?? null;
  const isWriting = text.trim() !== "" && !chosen;
  return (
    <div className={styles.welcome} data-aside={isWriting || undefined} data-incognito={isIncognito || undefined} inert={isWriting}>
      <button type="button" className={styles.mask} aria-pressed={isIncognito} onClick={() => onIncognito(!isIncognito)}>
        <HatGlasses size={20} aria-hidden="true" />
        Inkognito
      </button>
      <div className={styles.hello}>
        <button
          type="button"
          className={styles.rajka}
          hidden={isTalking}
          aria-label="Razgovor glasom sa Rajkom"
          title="Razgovaraj sa Rajkom"
          onClick={(event) => {
            const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
            onTalk({ x: left + width / 2, y: top + height / 2 });
          }}
        >
          <RajkaFace mood="idle" getLevel={silent} />
        </button>
        <h2>{isIncognito ? "Ovo ostaje među nama" : greeting}</h2>
        <p>
          {isIncognito
            ? `Ništa ne pamtim, a chat se briše kad otvoriš drugi.${seesPlanner ? " Obaveze i dalje vidim." : ""} Pitanja i ovde idu AI servisu.`
            : day || (isTalking ? "Pričaj ili piši." : "Dodirni me i pričaj, ili piši.")}
        </p>
        {!isIncognito && day && (
          <button type="button" className={styles.act} onClick={() => onSend(PLAN_DAY)}>
            Složimo dan
          </button>
        )}
        {privacy && !isIncognito && (
          <label className={ui.checkLabel}>
            Privatan chat
            <input type="checkbox" role="switch" checked={privacy.isPrivate} onChange={(event) => privacy.onChange(event.target.checked)} />
          </label>
        )}
      </div>
      <div className={styles.tools}>
        <input
          ref={camera}
          type="file"
          hidden
          accept="image/*"
          capture="environment"
          aria-label="Slikaj"
          onChange={(event) => {
            onAddFiles([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
        <button type="button" onClick={() => camera.current?.click()}>
          <span>
            <Camera size={22} aria-hidden="true" />
          </span>
          Slikaj
        </button>
        {TOOLS.map((tool) => (
          <button key={tool.name} type="button" aria-pressed={tool === chosen} onClick={() => onTool(tool === chosen ? null : tool)}>
            <span>
              <tool.Icon size={22} aria-hidden="true" />
            </span>
            {tool.name}
          </button>
        ))}
      </div>
      {chosen && (
        <div className={styles.endings}>
          {chosen.endings.map((ending) => (
            <button key={ending} type="button" className={ui.chip} onClick={() => onText(`${chosen.start}${ending} `)}>
              {ending}
            </button>
          ))}
        </div>
      )}
      {last && !isIncognito && !chosen && (
        <Link href={`/agent?chat=${last.id}`} prefetch={false} className={styles.last}>
          <MessageCircle size={20} aria-hidden="true" />
          <span>
            <strong>Nastavi: {chatName(last)}</strong>
            <small>{last.preview}</small>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
