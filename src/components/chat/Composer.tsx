"use client";

import { AppWindow, ArrowUp, AudioLines, Brain, ChartColumn, ChevronDown, FileText, Film, Globe, Mic, Plus, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ACCEPTED_FILES } from "@/lib/chat-files";
import { describeEffort, type ChatModel } from "@/lib/chat-models";
import { formatCount } from "@/lib/format";
import { MAX_MESSAGE } from "@/lib/validation";
import { findWebChoice, type WebMode } from "@/lib/web-modes";
import { isAndroidApp } from "../nativeApp";
import ui from "../ui.module.css";
import { AddFileSheet } from "./AddFileSheet";
import type { Draft } from "./attachments";
import styles from "./chat.module.css";
import { useDictation } from "./useDictation";
import { useHold } from "./useHold";

type Props = {
  ref: React.RefObject<HTMLTextAreaElement | null>;
  text: string;
  onText: (text: string) => void;
  files: Draft[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (file: Draft) => void;
  /** Pre nego što mikrofon počne da sluša. */
  onDictate: () => void;
  /** Slike se još smanjuju. */
  isPreparing: boolean;
  think: boolean;
  onThink: (think: boolean) => void;
  /** Nivo razmišljanja ChatGPT modela. */
  effort: string | null;
  onEffort: () => void;
  /** Uz pitanje ide i uputstvo za crtanje. */
  visuals: boolean;
  onVisuals: (visuals: boolean) => void;
  /** Uz pitanje ide i uputstvo o aplikaciji. */
  guide: boolean;
  onGuide: (guide: boolean) => void;
  /** Kako Rajka koristi internet uz ovo pitanje. Uz NVIDIA modele se bira u meniju, a uz ChatGPT samo uključuje. */
  web: WebMode;
  onWeb: () => void;
  /** Zadržan dodir na globusu */
  onWebOff: () => void;
  model: ChatModel;
  onModel: () => void;
  isBusy: boolean;
  /** null dok server ne potvrdi pitanje, jer dotle nema šta da se zaustavi. */
  onStop: (() => void) | null;
  onSend: (text: string) => void;
  /** Poruka čeka da Rajka završi, pa se šalje sama. */
  isQueued: boolean;
  onQueue: (isQueued: boolean) => void;
  /** Razgovor glasom, iz dugmeta čija je sredina `from`. */
  onTalk: (from: { x: number; y: number }) => void;
  /** Postoji samo dok se menja poslednje pitanje. */
  onCancelEdit: (() => void) | null;
  error: string;
};

/** Dugme koje samo nešto uključi ne uzima fokus polju za pisanje, pa tastatura na telefonu ostaje otvorena. */
const keepKeyboard = { onMouseDown: (event: React.MouseEvent) => event.preventDefault() };

export function Composer(props: Props) {
  const { ref, text, onText, files, onAddFiles, onRemoveFile, isPreparing, think, onThink, web, onWeb, onWebOff } = props;
  const { effort, onEffort, visuals, onVisuals, guide, onGuide, model, onModel, isBusy, onStop, onSend, isQueued, onQueue, onTalk, onCancelEdit, onDictate, error } = props;
  const picker = useRef<HTMLInputElement>(null);
  const [isAdding, setIsAdding] = useState(false);
  const dictation = useDictation({ field: ref, text, onText, onStart: onDictate });
  const globe = useHold(onWeb, web !== "off" ? onWebOff : null);
  const isEditing = onCancelEdit !== null;
  const { cancel: cancelDictation } = dictation;
  // Izmena pitanja i nova poruka imaju svaka svoj tekst, pa diktiranje ne prelazi iz jedne u drugu.
  useEffect(() => cancelDictation, [cancelDictation, isEditing]);
  const isTooLong = text.trim().length > MAX_MESSAGE;
  const hasContent = text.trim() !== "" || (files.length > 0 && !isEditing);
  const unseen = isEditing
    ? undefined
    : files.find(({ kind }) => (kind === "image" || kind === "video") && model.media[kind] === 0);
  const canSend = !isPreparing && !isTooLong && !unseen && hasContent;
  const problem = isTooLong
    ? `Poruka ima ${formatCount(text.trim().length)} znakova, a može najviše ${formatCount(MAX_MESSAGE)}.`
    : unseen
      ? `${model.label} ne gleda ${unseen.kind === "video" ? "video" : "slike"}. Izaberi drugi model ili ukloni prilog.`
      : error;
  const send = () => {
    if (!canSend) return;
    dictation.cancel();
    if (isBusy) onQueue(true);
    else onSend(text.trim());
  };

  return (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <p id="chat-error" role="alert" className={ui.error}>
        {problem}
      </p>
      {onCancelEdit && (
        <div className={styles.editing}>
          <span>Menjaš poslednje pitanje</span>
          <button
            type="button"
            className={ui.iconButton}
            aria-label="Odustani od izmene"
            title="Odustani od izmene"
            onClick={onCancelEdit}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
      )}
      {isQueued && (
        <div className={styles.editing} role="status">
          <span>Šalje se čim Rajka završi</span>
          <button type="button" className={ui.iconButton} aria-label="Nemoj da pošalješ" title="Nemoj da pošalješ" onClick={() => onQueue(false)}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className={styles.box}>
        {files.length > 0 && !isEditing && (
          <ul className={styles.drafts} aria-label="Prilozi">
            {files.map((file) => (
              <li key={file.key}>
                {file.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- slika je samo u pregledaču
                  <img src={file.url} alt={file.name} title={file.name} />
                ) : file.kind === "video" ? (
                  <Film size={20} aria-hidden="true" />
                ) : (
                  <FileText size={20} aria-hidden="true" />
                )}
                {!file.url && <span>{file.name}</span>}
                <button
                  type="button"
                  className={ui.iconButton}
                  aria-label={`Ukloni: ${file.name}`}
                  title="Ukloni"
                  onClick={() => onRemoveFile(file)}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={ref}
          rows={1}
          aria-label="Poruka za Rajku"
          aria-describedby="chat-error"
          aria-invalid={isTooLong || undefined}
          placeholder={dictation.isOn ? "Slušam…" : "Pitaj Rajku, Rajka zna"}
          value={text}
          onChange={(event) => {
            dictation.cancel(); // kucanje preuzima polje
            onText(event.target.value);
          }}
          onPaste={(event) => {
            const pasted = [...event.clipboardData.files];
            // Tekst iz Word-a nosi i svoju sliku, pa tada važi tekst.
            if (pasted.length === 0 || isEditing || event.clipboardData.types.includes("text/plain")) return;
            event.preventDefault();
            onAddFiles(pasted);
          }}
          onKeyDown={(event) => {
            // Na telefonu Enter pravi novi red, a šalje se dugmetom.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            if (window.matchMedia("(pointer: coarse)").matches) return;
            event.preventDefault();
            send();
          }}
        />
        <div className={styles.boxActions}>
          <input
            ref={picker}
            type="file"
            hidden
            multiple
            accept={ACCEPTED_FILES}
            aria-label="Izaberi fajlove"
            onChange={(event) => {
              onAddFiles([...(event.target.files ?? [])]);
              event.target.value = ""; // da isti fajl može ponovo da se izabere
            }}
          />
          <button
            type="button"
            className={styles.tool}
            aria-label="Dodaj fajl"
            title="Dodaj sliku, video, PDF ili tekstualni fajl"
            disabled={isEditing}
            onClick={() => (isAndroidApp() ? setIsAdding(true) : picker.current?.click())}
          >
            <Plus size={22} aria-hidden="true" />
          </button>
          {model.provider === "nvidia" && (
            <button
              type="button"
              className={styles.tool}
              aria-pressed={think}
              aria-label="Razmisli duže"
              title="Razmisli duže: sporije, ali tačnije kod računanja, koda i težih pitanja"
              {...keepKeyboard}
              onClick={() => onThink(!think)}
            >
              <Brain size={20} aria-hidden="true" />
            </button>
          )}
          {model.reasoning && effort && (
            <button
              type="button"
              className={styles.tool}
              aria-haspopup="dialog"
              aria-label={`Razmišljanje: ${describeEffort(effort).name}`}
              title={`Razmišljanje: ${describeEffort(effort).name}`}
              onClick={onEffort}
            >
              <span className={styles.effort} aria-hidden="true">
                <Brain size={20} />
                <span>
                  {model.reasoning.levels.map((level, index, levels) => (
                    <i key={level} data-on={index <= levels.indexOf(effort) || undefined} />
                  ))}
                </span>
              </span>
            </button>
          )}
          <button
            type="button"
            className={styles.tool}
            aria-pressed={visuals}
            aria-label="Grafikoni i dijagrami"
            title={visuals ? "Rajka može da crta grafikone i dijagrame" : "Uključi grafikone i dijagrame"}
            {...keepKeyboard}
            onClick={() => onVisuals(!visuals)}
          >
            <ChartColumn size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${styles.tool} ${styles.holdable}`}
            {...globe}
            {...(model.provider !== "nvidia" && keepKeyboard)}
            {...(model.provider === "nvidia"
              ? { "aria-haspopup": "dialog", "aria-label": `Internet: ${findWebChoice(web).name}`, title: `Internet: ${findWebChoice(web).name}` }
              : {
                  "aria-pressed": web !== "off",
                  "aria-label": "Pretraga interneta",
                  title: web !== "off" ? "Rajka sme da pretražuje internet" : "Uključi pretragu interneta",
                })}
            data-on={web !== "off" || undefined}
          >
            <Globe size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.tool}
            aria-pressed={guide}
            aria-label="Upravljanje aplikacijom"
            title={guide ? "Rajka zna kako radi aplikacija i otvara ono što tražiš" : "Uključi upravljanje aplikacijom"}
            {...keepKeyboard}
            onClick={() => onGuide(!guide)}
          >
            <AppWindow size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.modelButton}
            aria-haspopup="dialog"
            aria-label={`Model: ${model.label}`}
            title={`Model: ${model.name}`}
            onClick={onModel}
          >
            <span>{model.label}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          <span className={styles.gap} />
          <button
            type="button"
            className={styles.tool}
            aria-pressed={dictation.isOn}
            aria-label="Diktiranje"
            title={dictation.isOn ? "Zaustavi diktiranje" : "Diktiraj poruku"}
            data-listening={(dictation.isOn && !dictation.isStopping) || undefined}
            {...keepKeyboard}
            onClick={dictation.toggle}
          >
            <Mic size={20} aria-hidden="true" />
          </button>
          {isBusy && (isQueued || !canSend) ? (
            <button
              type="button"
              className={styles.stop}
              aria-label="Zaustavi"
              title="Zaustavi"
              disabled={!onStop}
              onClick={onStop ?? undefined}
            >
              <Square size={16} fill="currentColor" aria-hidden="true" />
            </button>
          ) : text.trim() === "" && files.length === 0 && !isPreparing && !isEditing ? (
            // Nema šta da se pošalje, pa na istom mestu počinje razgovor.
            <button
              type="button"
              className={styles.send}
              aria-label="Razgovor glasom"
              title="Razgovaraj sa Rajkom"
              onClick={(event) => {
                dictation.cancel();
                const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
                onTalk({ x: left + width / 2, y: top + height / 2 });
              }}
            >
              <AudioLines size={22} aria-hidden="true" />
            </button>
          ) : (
            <button type="submit" className={styles.send} aria-label="Pošalji" title={isBusy ? "Pošalji čim Rajka završi" : "Pošalji"} disabled={!canSend}>
              <ArrowUp size={22} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {isAdding && <AddFileSheet onAdd={onAddFiles} onClose={() => setIsAdding(false)} />}
    </form>
  );
}
