"use client";

import { ArrowDown, Bookmark, ChevronDown, FileText, Film, HatGlasses, Lock, Menu, Pencil, RefreshCw, SquarePen, Users, Volume2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { markRead } from "@/actions/channels";
import { keepIncognito, stopAnswer } from "@/actions/chats";
import type { AgentAction, AgentTask } from "@/lib/agent-state";
import { findLinkToOpen, type ChatPlace, type OpenedLink } from "@/lib/app-guide";
import { MAX_FILES } from "@/lib/chat-files";
import { limitFor } from "@/lib/chat-memory";
import { countActive, type JobGroup } from "@/lib/jobs-text";
import { findEffort, MAIN_MODEL, type ChatModel } from "@/lib/chat-models";
import { readChatEvents } from "@/lib/chat-stream";
import { chatName } from "@/lib/chat-text";
import { listSources } from "@/lib/sources";
import { capAfter, type RajkaSettings } from "@/lib/rajka-settings";
import { hasWords } from "@/lib/search-match";
import type { SearchUsage } from "@/lib/tavily";
import { findWebChoice, type WebMode } from "@/lib/web-modes";
import { readAnswer } from "@/lib/speech";
import type { Chat, ChatMemory, ChatMessage } from "@/lib/types";
import { joinAnswer, splitAnswer, withoutVisuals } from "@/lib/visuals";
import { useAction, useApp } from "../AppProvider";
import { useReadAloud } from "../ReadAloud";
import { findObstacle } from "../speechInput";
import { Talk, type TalkHandle } from "../talk/Talk";
import type { Follow } from "../talk/conversation";
import ui from "../ui.module.css";
import { AgentCard } from "./AgentCard";
import { AnswerMenu } from "./AnswerMenu";
import { ChannelIcon } from "./ChannelIcon";
import { ChannelIntro, EmptyMain, FitNote, MainSheet, MoveSheet, News } from "./Channels";
import { ChannelSheet } from "./ChannelSheet";
import { prepareFile, toShown, type Draft, type ShownFile } from "./attachments";
import { ChatImage } from "./ChatImage";
import { ChatList } from "./ChatList";
import { ChatSheet } from "./ChatSheet";
import { Composer } from "./Composer";
import { ContextButton, ContextSheet } from "./ContextSheet";
import { EffortSheet } from "./EffortSheet";
import { CopyButton } from "./Markdown";
import { ChangeNotes } from "./ChangeNotes";
import { MemoryNotes } from "./MemoryNote";
import { ModelSheet, type ChatGptChoice } from "./ModelSheet";
import { NewChatLink } from "./NewChatLink";
import { OpenHere, pageHref } from "./OpenHere";
import { Looked, PlannerRefs } from "./PlannerRefs";
import { Sources } from "./Sources";
import { FinishedJobs, JobResults, JobsCard } from "./Jobs";
import { useIncognito } from "./useIncognito";
import { useRefresh } from "./useRefresh";
import { useSwipeOpen } from "./useSwipeOpen";
import { useChatChoice } from "./useChatChoice";
import { WebSheet } from "./WebSheet";
import { Welcome, type Tool } from "./Welcome";
import { Answer } from "./visuals/Answer";
import styles from "./chat.module.css";

/** Šta piše dok Rajka nešto radi pre odgovora. */
const WORKING = { looking: "Gledam obaveze…", recalling: "Tražim po chatovima…", docs: "Radim u ASI Docs-u…", changing: "Upisujem izmenu…", delegating: "Pokrećem u pozadini…" };

const LOST = "Veza je pukla. Odgovor će stići u chat.";

type ShownQuestion = Pick<ChatMessage, "content" | "authorId" | "authorName"> & { files: ShownFile[] };

const toQuestion = (message: ChatMessage): ShownQuestion => ({ ...message, files: message.files.map(toShown) });

/** Odgovor koji upravo stiže. */
type Live = {
  run: number;
  /** null dok server ne napravi nov chat. */
  chatId: string | null;
  isNew: boolean;
  /** null dok server ne sačuva pitanje. */
  questionId: string | null;
  question: ShownQuestion;
  /** Raniji odgovor na isto pitanje. */
  replacedId: string | null;
  text: string;
  /** Šta radi dok ne piše. */
  status: "thinking" | "searching" | keyof typeof WORKING | null;
  /** Šta piše dok koristi internet. */
  searching: string;
  /** Šta piše dok se čeka prva reč. */
  waiting: string;
  /** Posao agenta, kad on radi. */
  task: AgentTask | null;
};

/** Posle neuspeha je pitanje ili sačuvano, ili vraćeno u polje. */
type Problem = { chatId: string | null; message: string; isSaved: boolean };

/** Nedovršena poruka i fajlovi čekaju povratak na isti chat, npr. posle prelaska na Plan. Traje dok se aplikacija ne osveži. */
const unsent = new Map<string, { text: string; files: Draft[] }>();

const isAfter = (message: ChatMessage, id: string) => Number(message.id) > Number(id);

/** Navigacija se skriva samo dok je otvorena tastatura; samo polje ostaje u fokusu i kad se ona zatvori. */
function useKeyboardFlag() {
  useEffect(() => {
    const root = document.documentElement;
    let width = window.innerWidth;
    let tallest = window.innerHeight;
    const update = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = 0;
      }
      tallest = Math.max(tallest, window.innerHeight);
      const isTouch = window.matchMedia("(pointer: coarse)").matches;
      const isTyping = document.activeElement?.matches("input, textarea") ?? false;
      root.toggleAttribute("data-keyboard", isTouch && isTyping && tallest - window.innerHeight > 150);
    };
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
      root.removeAttribute("data-keyboard");
    };
  }, []);
}

const SHOWN_MS = 3000;

/** Dovodi na ekran poruku iz pretrage, i to deo u kome je nađena reč, i kratko ga označi. */
function showMessage(id: string, word: string): boolean {
  const message = document.getElementById(`poruka-${id}`);
  if (!message) return false;
  const texts = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
  let part: HTMLElement | null = null;
  while (word && !part && texts.nextNode()) {
    if (hasWords(texts.currentNode.textContent ?? "", [word])) part = texts.currentNode.parentElement;
  }
  const shown = part ?? message;
  shown.scrollIntoView({ block: part ? "center" : "start" });
  shown.dataset.shown = "";
  setTimeout(() => delete shown.dataset.shown, SHOWN_MS);
  return true;
}

/**
 * Drži dno razgovora na ekranu dok odgovor raste, osim ako je strana pomerena naviše ili otvorena na poruci iz pretrage.
 * `resultId` je poslednja poruka kad je uz nju ceo rezultat posla: tada se vidi njen početak, a ne kraj dugog teksta.
 */
function useStickToBottom(chatId: string | null, messageId: string | null, word: string, resultId: string | null) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const isStuck = useRef(true);
  const [isAway, setIsAway] = useState(false);

  const toBottom = useCallback(() => {
    isStuck.current = true;
    setIsAway(false);
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, []);

  useLayoutEffect(() => {
    isStuck.current = !messageId || !showMessage(messageId, word);
    const element = scroller.current!;
    if (isStuck.current) element.scrollTop = element.scrollHeight;
  }, [chatId, messageId, word]);

  useLayoutEffect(() => {
    if (!resultId || !isStuck.current) return;
    isStuck.current = false;
    document.getElementById(`poruka-${resultId}`)?.scrollIntoView({ block: "start" });
  }, [chatId, resultId]);

  useEffect(() => {
    const element = scroller.current!;
    const observer = new ResizeObserver(() => {
      if (isStuck.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, []);

  const onScroll = () => {
    const { scrollHeight, scrollTop, clientHeight } = scroller.current!;
    const distance = scrollHeight - scrollTop - clientHeight;
    isStuck.current = distance < 60;
    setIsAway(distance > 240);
  };
  return { scroller, content, isAway, toBottom, onScroll };
}

type Props = {
  /** „Sve“, koje se otvara kad u adresi nije izabrano ništa drugo. null kad je vlasnik isključio kanale, pa postoje samo chatovi. */
  mainId: string | null;
  /** Pozdrav i rečenica o danu, samo na ekranu za nov chat. */
  welcome: { greeting: string; day: string } | null;
  chats: Chat[];
  messages: ChatMessage[];
  /** null u novom chatu */
  memory: ChatMemory | null;
  chatGpt: ChatGptChoice;
  /** Poslovi agenta u ovom chatu, po pitanjima. */
  tasks: AgentTask[];
  /** Poslovi u pozadini, iz svih kanala koje nalog vidi. */
  jobs: JobGroup[];
  /** Krediti za internet uz NVIDIA modele, ili null ako nije podešen. */
  searchUsage: SearchUsage | null;
  settings: RajkaSettings;
};

export function ChatView({ mainId, welcome, chats, messages, memory, tasks, jobs, chatGpt, searchUsage, settings }: Props) {
  const { user, others, showToast, startAdding } = useApp();
  const { pending: isStopping, run: runAction } = useAction();
  const router = useRouter();
  const params = useSearchParams();
  /** null je nov chat. */
  const idIn = (address: Pick<URLSearchParams, "get" | "has">) => address.get("chat") || (address.has("nov") ? null : mainId);
  const chatId = idIn(params);
  const chat = chats.find(({ id }) => id === chatId) ?? null;

  const [live, setLive] = useState<Live | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const unsentKey = `${user.id}-${chatId ?? ""}`;
  const [text, setText] = useState(() => unsent.get(unsentKey)?.text ?? "");
  const [files, setFiles] = useState<Draft[]>(() => unsent.get(unsentKey)?.files ?? []);
  const [preparing, setPreparing] = useState(0);
  const { model, chooseModel, effort, think, visuals, guide, web, creditCap, choose } = useChatChoice(chat, settings, chatGpt.models);
  /** ChatGPT modeli imaju samo svoju pretragu, pa je za njih svaki način isti. */
  const webFor = ({ provider }: ChatModel): WebMode => (provider === "nvidia" || web === "off" ? web : "search");
  const setWeb = (mode: WebMode) => choose({ web: mode, creditCap: capAfter(mode, { web, creditCap }, settings) });
  /** Granica za posao koji Rajka vodi sama, i kad je u međuvremenu izabran drugi način. */
  const taskCap = web === "agent" ? creditCap : settings.taskCredits;
  /** Nov chat koji bi po podešavanjima bio zajednički može da se zaključa pre prvog pitanja. */
  const [isNewPrivate, setIsNewPrivate] = useState(settings.isPrivate);
  const [isNewIncognito, setIsNewIncognito] = useState(false);
  if (chat && isNewIncognito) setIsNewIncognito(false);
  const isIncognito = chat ? chat.isIncognito : isNewIncognito;
  const [isWebOpen, setIsWebOpen] = useState(false);
  const [isEffortOpen, setIsEffortOpen] = useState(false);
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [editing, setEditing] = useState<{ questionId: string; draft: string } | null>(null);
  /** Poruka je poslata dok Rajka piše, pa čeka u polju i odlazi čim ona završi. */
  const [isQueued, setIsQueued] = useState(false);
  const sendQueued = useRef<() => void>(() => {});
  const [isListOpen, setIsListOpen] = useState(false);
  const left = useRef({ key: unsentKey, text, files });
  useEffect(() => {
    left.current = { key: unsentKey, text: editing ? editing.draft : text, files };
  });
  useEffect(() => {
    // Vraćeno je u polje, pa više ne čeka.
    unsent.delete(left.current.key);
    return () => {
      const { key, ...message } = left.current;
      if (message.text.trim() || message.files.length > 0) unsent.set(key, message);
    };
  }, []);
  const root = useRef<HTMLDivElement>(null);
  const openList = useCallback(() => setIsListOpen(true), []);
  useSwipeOpen(root, openList);
  const [isContextOpen, setIsContextOpen] = useState(false);
  const [optionsId, setOptionsId] = useState<string | null>(null);
  /** Prozor za nov kanal, ili za chat koji postaje kanal. */
  const [newChannel, setNewChannel] = useState<{ from: Chat | null; name: string } | null>(mainId && params.get("nov") === "kanal" ? { from: null, name: "" } : null);
  const openNewChannel = mainId ? () => setNewChannel({ from: null, name: "" }) : null;
  const [movingId, setMovingId] = useState<string | null>(null);
  /** Šta je uključio izabrani alat na ekranu za nov chat, da se vrati kad se izabere drugi. */
  const [switched, setSwitched] = useState<Tool["needs"]>(undefined);
  const field = useRef<HTMLTextAreaElement>(null);
  const lastRun = useRef(0);
  /** Otvara link iz upravo završenog odgovora, sa stanjem chata koje tada važi. */
  const openLink = useRef<(link: OpenedLink) => void>(() => {});
  const request = useRef<AbortController | null>(null);
  const { scroller, content, isAway, toBottom, onScroll } = useStickToBottom(chatId, params.get("poruka"), params.get("rec") ?? "", messages.at(-1)?.results.length ? messages.at(-1)!.id : null);
  const { isReading, start: startReading, stop: stopReading, player } = useReadAloud();
  const [readId, setReadId] = useState<string | null>(null);
  /** Otvoren razgovor glasom: odakle se širi, poslednja poruka pre njega, da li je Rajka spuštena, i chat u kome traje. Nov chat usput dobije id. */
  const [talk, setTalk] = useState<{ from: { x: number; y: number }; after: string | null; isDocked: boolean; chats: (string | null)[] } | null>(null);
  const closeTalk = useCallback(() => setTalk(null), []);
  const dockTalk = useCallback((isDocked: boolean) => setTalk((current) => current && { ...current, isDocked }), []);
  const talkHandle = useRef<TalkHandle>(null);
  /** Dokle je razgovor glasom stigao sa porukama koje je Rajka napisala sama. */
  const toldId = useRef("0");
  const bottom = useRef<HTMLDivElement>(null);
  // Pored spuštene Rajke može da se otvori drugi chat. Razgovor glasom ne prelazi u njega.
  if (talk && !talk.chats.includes(chatId)) setTalk(null);
  useKeyboardFlag();

  // Čitanje ne prelazi u drugi chat.
  useEffect(() => stopReading, [chatId, stopReading]);

  // Odgovor se i dalje piše na serveru; prekida se samo njegovo praćenje.
  useEffect(() => () => request.current?.abort(), []);

  const isLiveHere = live !== null && (live.chatId === chatId || (live.isNew && chatId === null));
  const isLiveSaved =
    live?.questionId != null &&
    messages.some((message) => message.role === "assistant" && !message.jobGroupId && isAfter(message, live.questionId!) && message.id !== live.replacedId);
  const active = isLiveHere && !isLiveSaved ? live : null;
  /** Odgovor pokrenut sa drugog uređaja ili naloga, ili pre osvežavanja strane. */
  const isAnsweringElsewhere = !active && chat !== null && chat.isAnswering;
  const isBusy = active !== null || isAnsweringElsewhere;
  const isMissing = chatId !== null && !chat && !active;
  const incognito = useIncognito(chatId, !params.has("chat") && !params.has("nov"), isMissing);

  const { questionId } = active ?? {};
  const shown = questionId ? messages.filter((message) => !isAfter(message, questionId) && message.id !== questionId) : messages;
  const last = shown.at(-1);
  const lastQuestion = messages.findLast((message) => message.role === "user");
  const isEditing = editing !== null && !isBusy && editing.questionId === lastQuestion?.id;
  const problemHere = problem?.chatId === chatId && !isBusy ? problem : null;
  /** Posao na poslednjem pitanju: samo on može da se nastavi. */
  const lastTask = tasks.find((task) => task.questionId === lastQuestion?.id) ?? null;
  const isUnanswered = !isBusy && last?.role === "user" && !lastTask;
  const showAuthors = chat?.isPrivate === false || messages.some(({ authorId }) => authorId !== null && authorId !== user.id);

  /** Poslovi rade i dok je korisnik na ovoj strani, a Rajka posle njih nastavlja sama. */
  const hasWork = jobs.some((group) => (group.chatId === chatId || isListOpen) && (group.state === "closing" || group.state === "running" || countActive(group.jobs) !== ""));
  useRefresh(isAnsweringElsewhere ? 2000 : active ? null : hasWork ? (talk ? 2000 : 4000) : chat && !chat.isPrivate ? 8000 : null);

  const isTalking = talk !== null;
  useEffect(() => {
    if (!isTalking) return;
    for (const message of messages) {
      if (!message.jobGroupId || !isAfter(message, toldId.current)) continue;
      toldId.current = message.id;
      talkHandle.current?.tell(joinAnswer(splitAnswer(message.content)));
    }
  }, [messages, isTalking]);

  const channels = chats.filter(({ kind }) => kind === "channel");
  const seenId = chat?.isUnread && !active ? messages.at(-1)?.id : undefined;
  useEffect(() => {
    if (chatId && seenId) markRead(chatId, seenId).catch(() => {}); // Ako ne uspe, kanal samo ostaje označen.
  }, [chatId, seenId]);

  const focusField = () => {
    // Na telefonu bi ovo samo otvorilo tastaturu.
    if (!window.matchMedia("(pointer: coarse)").matches) field.current?.focus();
  };

  const startNew = () => {
    closeTalk();
    incognito.discard();
    setIsNewIncognito(false);
    setIsNewPrivate(settings.isPrivate);
    setSwitched(undefined);
    request.current?.abort();
    setLive(null);
    setProblem(null);
    setIsListOpen(false);
    focusField();
  };

  const addFiles = async (added: File[]) => {
    if (added.length === 0) return;
    setProblem(null);
    setPreparing((count) => count + 1);
    const prepared = await Promise.all(added.slice(0, MAX_FILES).map(prepareFile));
    setPreparing((count) => count - 1);
    const ready = prepared.filter((file) => typeof file !== "string");
    const refusals = prepared.filter((file) => typeof file === "string");
    if (files.length + ready.length > MAX_FILES || added.length > MAX_FILES) refusals.push(`Uz jedno pitanje idu najviše ${MAX_FILES} fajla.`);
    setFiles((current) => [...current, ...ready].slice(0, MAX_FILES));
    if (refusals.length > 0) setProblem({ chatId, message: refusals.join(" "), isSaved: false });
  };

  const ask = async (mode: "send" | "retry" | "edit", content: string, attached: Draft[] = [], asked = model, action: AgentAction | null = null, follow: Follow | null = null) => {
    // Upisano pitanje nema glas, pa Rajka dotle ne sluša.
    if (!follow) talkHandle.current?.pause();
    const run = ++lastRun.current;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const target = mode === "send" ? null : lastQuestion!;
    const ownQuestion = {
      content, authorId: user.id, authorName: user.name,
      files: mode === "edit" ? target!.files.map(toShown) : attached,
    };
    let savedIn: string | null = null;
    let hasEnded = false;
    /** Javlja razgovoru glasom, samo prvi put: posle odgovora stižu još ime chata i sažetak. */
    const end = (reason: string | null) => {
      if (!hasEnded) follow?.onEnd(reason);
      hasEnded = true;
    };

    setProblem(null);
    setLive({
      run, chatId, isNew: chatId === null, questionId: target?.id ?? null,
      question: mode === "retry" ? toQuestion(target!) : ownQuestion,
      replacedId: mode === "retry" ? (messages.find((message) => message.role === "assistant" && !message.jobGroupId && isAfter(message, target!.id))?.id ?? null) : null,
      text: "", status: null, searching: findWebChoice(webFor(asked)).working, waiting: asked.isUnreliable ? `Čekam da se ${asked.label} javi…` : "",
      // Posao koji se nastavlja vidi se odmah, a ne tek kad server javi prvi korak.
      task: action && action.type !== "replan" ? lastTask : null,
    });
    toBottom();

    const update = (change: Partial<Live>) => setLive((current) => (current?.run === run ? { ...current, ...change } : current));
    /** Umesto praćenja ostaje ono što je na serveru. */
    const giveUp = (next: Problem | null) =>
      startTransition(() => {
        setLive((current) => (current?.run === run ? null : current));
        if (next) setProblem(next);
        router.refresh();
      });

    const body = new FormData();
    body.set("question", JSON.stringify({ chatId, mode, text: content, model: asked.id, think, effort: findEffort(asked, effort), visuals, guide, spoken: follow !== null, web, creditCap: action ? taskCap : creditCap, isPrivate: isNewPrivate, isIncognito: isNewIncognito, ...(action && { action }) }));
    for (const { blob, name } of attached) body.append("files", blob, name);

    let refusal = "Poruka nije poslata. Proveri vezu, pa pokušaj ponovo.";
    try {
      const response = await fetch("/api/rajka", { method: "POST", body, signal: controller.signal });
      if (!response.ok || !response.body) {
        if ([400, 401, 409].includes(response.status)) refusal = await response.text();
        throw new Error(refusal);
      }
      let answer = "";
      let isFinished = false;
      for await (const events of readChatEvents(response.body)) {
        let hasText = false;
        for (const event of events) {
          if (event.type === "start") {
            savedIn = event.chatId;
            if (chatId === null && isNewIncognito) incognito.remember(event.chatId);
            if (chatId === null) setTalk((current) => current && { ...current, chats: [...current.chats, event.chatId] });
            update({ chatId: event.chatId, questionId: event.questionId });
            // Ako je u međuvremenu otvoren drugi chat, ostaje on.
            const isStillHere = idIn(new URLSearchParams(window.location.search)) === null;
            if (!isStillHere && chatId === null && isNewIncognito) incognito.discard();
            if (chatId === null && isStillHere) router.replace(`/agent?chat=${event.chatId}`, { scroll: false });
          } else if (event.type === "thinking" || event.type === "searching" || event.type === "looking" || event.type === "recalling" || event.type === "docs" || event.type === "changing" || event.type === "delegating") update({ status: event.type });
          else if (event.type === "task") update({ task: event.task, status: null });
          else if (event.type === "paused") {
            isFinished = true;
            end(null);
            giveUp(null);
          }
          else if (event.type === "text") {
            answer += event.text;
            hasText = true;
          } else if (event.type === "error") {
            isFinished = true;
            end(event.message);
            giveUp({ chatId: savedIn, message: event.message, isSaved: true });
          } else {
            // „done“, „title“, „summary“ i „memory“
            isFinished = true;
            if (hasText) follow?.onText(answer);
            end(null);
            startTransition(() => router.refresh());
            const link = event.type === "done" && !event.isPartial ? findLinkToOpen(content, answer) : null;
            // Ako je u međuvremenu otvoreno nešto drugo, ostaje samo link.
            const isWatching =
              document.visibilityState === "visible" && !document.querySelector(follow ? "dialog[open]" : "dialog[open]:not([data-docked])") &&
              idIn(new URLSearchParams(window.location.search)) === savedIn;
            if (link && isWatching) openLink.current(link);
          }
        }
        if (!hasText) continue;
        update({ text: answer, status: null });
        follow?.onText(answer);
      }
      end(LOST);
      if (!isFinished) giveUp(null);
    } catch {
      if (controller.signal.aborted) return end(null);
      end(savedIn ? LOST : refusal);
      if (savedIn) return giveUp(null); // Veza je pukla, a server i dalje piše odgovor.
      if (mode !== "retry") setText((current) => current || content);
      if (attached.length > 0) setFiles((current) => (current.length > 0 ? current : attached));
      if (mode === "edit") setEditing({ questionId: target!.id, draft: "" });
      giveUp({ chatId, message: refusal, isSaved: mode === "retry" });
    }
  };

  const send = (content: string) => {
    const mode = isEditing ? "edit" : "send";
    setText(isEditing ? editing.draft : "");
    setEditing(null);
    if (!isEditing) setFiles([]);
    void ask(mode, content, isEditing ? [] : files);
  };
  useEffect(() => {
    sendQueued.current = () => {
      setIsQueued(false);
      if (text.trim() || files.length > 0) send(text.trim());
    };
  });
  useEffect(() => {
    if (isQueued && !isBusy) sendQueued.current();
  }, [isQueued, isBusy]);
  const retry = () => void ask("retry", "");
  const continueTask = (action: AgentAction) => void ask("retry", "", [], model, action);
  const retryWithMain = () => {
    chooseModel(MAIN_MODEL);
    void ask("retry", "", [], MAIN_MODEL);
  };

  const stopId = active ? active.chatId : (chat?.id ?? null);
  const stop = stopId && !isStopping ? () => runAction(() => stopAnswer(stopId)) : null;
  const keep = (id: string) =>
    runAction(() => keepIncognito(id), {
      onSuccess: () => {
        incognito.forget();
        showToast({ message: "Chat je sačuvan i sada je u listi." });
      },
    });
  const options = chats.find(({ id }) => id === optionsId);
  const isOwner = chat?.ownerId === user.id;
  const isEmpty = !active && !isMissing && messages.length === 0;
  const contextModel = { ...model, contextLimit: limitFor(chat?.kind ?? "chat", model.contextLimit) };
  const targets = chat && isOwner && !isIncognito && !isBusy ? channels.filter(({ id }) => id !== chat.id) : [];
  const moving = messages.find(({ id }) => id === movingId);
  const lastChat = chats.filter(({ kind, isIncognito: isHidden }) => kind === "chat" && !isHidden).sort((one, other) => other.updatedAt - one.updatedAt)[0] ?? null;

  /** Započinje rečenicu i uključuje ono što za nju treba. Ono što je uključio prethodni alat se vraća. */
  const chooseTool = (tool: Tool | null) => {
    const isOn = { web: web !== "off" && switched !== "web", visuals: visuals && switched !== "visuals" };
    const needs = tool?.needs && !isOn[tool.needs] ? tool.needs : undefined;
    const mode: WebMode = needs === "web" ? "search" : isOn.web ? web : "off";
    choose({ web: mode, creditCap: mode === web ? creditCap : capAfter(mode, { web, creditCap }, settings), visuals: isOn.visuals || needs === "visuals" });
    setSwitched(needs);
    setText(tool?.start ?? "");
    if (tool) field.current?.focus();
  };

  const startTalk = (from: { x: number; y: number }) => {
    if (talk) return dockTalk(false);
    const obstacle = findObstacle();
    if (obstacle) return showToast({ message: obstacle });
    stopReading();
    toldId.current = messages.at(-1)?.id ?? "0";
    setTalk({ from, after: messages.at(-1)?.id ?? null, isDocked: true, chats: [chatId] });
  };
  /** Zadnji odgovor iz razgovora glasom, zbog izmena koje čekaju potvrdu. */
  const talked = talk && !active && last && last.id !== talk.after ? last : null;

  /** Obrisan je chat ili kanal iz liste. Ako je bio otvoren, ide se u „Sve“. */
  const leaveDeleted = (id: string) => {
    setOptionsId(null);
    if (id !== chatId) return;
    startNew();
    router.replace("/agent");
  };

  /** Link iz odgovora koji nešto otvara preko razgovora. */
  const openHere = (place: ChatPlace, entry: string) => {
    switch (place) {
      case "nova-obaveza": return startAdding({ text: entry });
      case "nova-navika": return startAdding({ what: "habit", text: entry });
      case "nov-podsetnik": return startAdding({ what: "reminder", text: entry });
      case "plan-nedelje": return startAdding({ what: "week" });
      case "sve":
        setIsListOpen(false);
        if (mainId) return router.push(`/agent?chat=${mainId}`);
      // Bez „Sve“ se otvara nov chat.
      case "novi-chat":
        startNew();
        return router.push("/agent?nov");
      case "nov-kanal": return mainId ? setNewChannel({ from: null, name: entry }) : showToast({ message: "Kanali su isključeni." });
      case "chatovi": return setIsListOpen(true);
      case "podesavanja-chata":
        if (chat && isOwner && !isIncognito) return setOptionsId(chat.id);
        return showToast({ message: "Podešavanja postoje samo za tvoj sačuvan chat." });
      case "model": return setIsModelOpen(true);
      case "kontekst": return setIsContextOpen(true);
      case "internet":
        if (model.provider === "nvidia") return setIsWebOpen(true);
        if (web === "off") setWeb("search");
        return showToast({ message: "Internet je uključen u ovom chatu." });
      case "razmisljanje":
        if (effort) return setIsEffortOpen(true);
        choose({ think: true });
        return showToast({ message: "Razmišljanje je uključeno u ovom chatu." });
      case "grafikoni":
        choose({ visuals: true });
        return showToast({ message: "Grafikoni i dijagrami su uključeni u ovom chatu." });
    }
  };
  useEffect(() => {
    openLink.current = (link) => {
      if ("place" in link) openHere(link.place, link.text);
      // Odlazak na drugu stranu bi obrisao započetu poruku.
      else if (!text.trim() && files.length === 0) router.push(pageHref(link, chatId));
    };
  });

  return (
    <div ref={root} className={styles.chat} data-chat data-docked={talk?.isDocked || undefined}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h1>
            {isIncognito ? (
              <span>Inkognito chat</span>
            ) : chat && isOwner ? (
              <button
                type="button"
                aria-haspopup="dialog"
                title={chat.kind === "channel" ? "Naziv, ikonica, opis i brisanje" : chat.kind === "main" ? "O glavnom razgovoru" : "Ime, kačenje na vrh, privatnost i brisanje"}
                onClick={() => setOptionsId(chat.id)}
              >
                {chat.kind === "channel" && <ChannelIcon icon={chat.icon} size={18} />}
                <span>{chatName(chat)}</span>
                <ChevronDown size={18} aria-hidden="true" />
              </button>
            ) : (
              <span>{chat ? chatName(chat) : chatId || active ? "Novi chat" : "Rajka"}</span>
            )}
          </h1>
          <p>
            {isIncognito ? <HatGlasses size={15} aria-hidden="true" /> : chat && (chat.isPrivate ? <Lock size={13} aria-hidden="true" /> : <Users size={14} aria-hidden="true" />)}
            {isIncognito
              ? "Rajka, AI · nije u listi"
              : !chat
              ? isNewPrivate
                ? "AI asistent"
                : `Rajka, AI · videće i ${others.join(", ") || "drugi nalozi"}`
              : chat.kind === "main"
                ? "Rajka, AI · tvoj glavni razgovor"
                : chat.isPrivate
                ? `Rajka, AI · ${chat.kind === "channel" ? "tvoj kanal" : "privatno"}`
                : `Rajka, AI · ${isOwner ? `vidi i ${others.join(", ")}` : `deli ${chat.ownerName}`}`}
          </p>
        </div>
        <ContextButton tokens={memory?.tokens ?? 0} model={contextModel} onClick={() => setIsContextOpen(true)} />
        <NewChatLink className={ui.iconButton} onNew={startNew} onNewChannel={openNewChannel}>
          <SquarePen size={22} aria-hidden="true" />
        </NewChatLink>
        <button
          type="button"
          className={ui.iconButton}
          aria-haspopup="dialog"
          aria-label="Razgovori"
          title="Razgovori"
          onClick={() => setIsListOpen(true)}
        >
          <Menu size={24} aria-hidden="true" />
        </button>
      </header>

      <OpenHere value={openHere}>
      <PlannerRefs messages={messages}>
      <div ref={scroller} className={styles.scroller} onScroll={onScroll}>
        <div ref={content} className={styles.thread} data-full={isEmpty || undefined}>
          {isMissing && (
            <div className={styles.empty}>
              <h2>Ovaj chat nije dostupan</h2>
              <p>Obrisan je ili je privatan.</p>
              <Link href="/agent?nov" className={ui.chip} onClick={startNew}>
                Novi chat
              </Link>
            </div>
          )}
          {isEmpty && chatId === null && (
            <Welcome
              greeting={welcome?.greeting ?? `Zdravo, ${user.name}`}
              day={welcome?.day ?? ""}
              last={lastChat}
              text={text}
              isIncognito={isIncognito}
              isTalking={talk?.isDocked ?? false}
              privacy={settings.isPrivate ? null : { isPrivate: isNewPrivate, onChange: setIsNewPrivate }}
              seesPlanner={settings.seesPlanner}
              onIncognito={setIsNewIncognito}
              onTalk={startTalk}
              onTool={chooseTool}
              onText={(next) => {
                setText(next);
                field.current?.focus();
              }}
              onSend={send}
              onAddFiles={(added) => void addFiles(added)}
            />
          )}
          {isEmpty && chat?.kind === "main" && <EmptyMain channels={channels} onNew={() => setNewChannel({ from: null, name: "" })} />}
          {isEmpty && chat?.kind === "chat" && <p className={styles.hint}>Ovaj chat je prazan.</p>}
          {!isMissing && chat?.kind === "channel" && <ChannelIntro channel={chat} isEmpty={isEmpty} canEdit={isOwner} onEdit={() => setOptionsId(chat.id)} />}

          {shown.map((message, index) => (
            <Fragment key={message.id}>
              {message.role === "user" ? (
                <>
                <Question id={`poruka-${message.id}`} question={toQuestion(message)} showAuthor={showAuthors} userId={user.id}>
                  {message.content && <CopyButton label="Kopiraj poruku" getText={() => message.content} />}
                  {!isBusy && !isEditing && message.id === lastQuestion?.id && message.authorId === user.id && (
                    <button
                      type="button"
                      className={ui.iconButton}
                      aria-label="Izmeni pitanje"
                      title="Izmeni pitanje"
                      onClick={() => {
                        setEditing({ questionId: message.id, draft: text });
                        setText(message.content);
                        field.current?.focus();
                      }}
                    >
                      <Pencil size={18} aria-hidden="true" />
                    </button>
                  )}
                </Question>
                {/* Odgovora nema, a izmena je ipak upisana. */}
                <ChangeNotes changes={message.changes} />
                </>
              ) : (
                <article id={`poruka-${message.id}`} className={styles.answer} aria-label="Rajka">
                  {message.jobGroupId && <FinishedJobs group={jobs.find(({ id }) => id === message.jobGroupId)} />}
                  <Answer text={message.content} />
                  {message.isPartial && <p className={styles.hint}>Odgovor nije završen.</p>}
                  <JobResults results={message.results} />
                  <ChangeNotes changes={message.changes} />
                  <Looked message={message} />
                  <MemoryNotes changes={message.memory} />
                  <FitNote message={message} channels={channels} isBusy={isBusy} />
                  <div className={styles.actions}>
                    <CopyButton label="Kopiraj odgovor" getText={() => [message.content, ...message.results.map(({ title, text }) => (message.results.length > 1 ? `## ${title}\n\n${text}` : text))].map(withoutVisuals).join("\n\n") + listSources(message.sources)} />
                    <button
                      type="button"
                      className={ui.iconButton}
                      aria-label={isReading && readId === message.id ? "Zaustavi čitanje" : "Pročitaj naglas"}
                      title={isReading && readId === message.id ? "Zaustavi čitanje" : "Pročitaj naglas"}
                      aria-pressed={isReading && readId === message.id}
                      onClick={() => {
                        if (isReading && readId === message.id) return stopReading();
                        setReadId(message.id);
                        // Sa oznakom bloka čitanje preskače i prikaz koji je model poslao bez nje.
                        talkHandle.current?.pause();
                        void startReading(readAnswer(joinAnswer(splitAnswer(message.content))));
                      }}
                    >
                      <Volume2 size={18} aria-hidden="true" />
                    </button>
                    {/* Nov odgovor bi poslove zadao ispočetka, pa se ne nudi. */}
                    {!isBusy && message === last && !message.jobGroupId && !jobs.some(({ messageId }) => messageId === message.id) && (
                      <button
                        type="button"
                        className={ui.iconButton}
                        aria-label="Napiši nov odgovor"
                        title="Napiši nov odgovor"
                        onClick={retry}
                      >
                        <RefreshCw size={18} aria-hidden="true" />
                      </button>
                    )}
                    <AnswerMenu message={message} onMove={targets.length > 0 && shown[index - 1]?.role === "user" ? () => setMovingId(message.id) : null} />
                    <Sources sources={message.sources} />
                  </div>
                </article>
              )}
              {jobs
                .filter(({ messageId }) => messageId === message.id)
                .map((group) => (
                  <JobsCard key={group.id} group={group} />
                ))}
              {tasks
                .filter(({ questionId }) => questionId === message.id)
                .map((task) => (
                  <AgentCard
                    key={`${task.id}-${task.status}`}
                    task={task}
                    isRunning={isAnsweringElsewhere && task === lastTask}
                    onAction={!isBusy && task === lastTask ? continueTask : null}
                    cap={taskCap}
                  />
                ))}
              {memory?.summary && message.id === memory.until && (
                <button type="button" className={styles.divider} aria-haspopup="dialog" onClick={() => setIsContextOpen(true)}>
                  <span>{chat?.kind === "channel" ? "Stariji deo Rajka pamti kroz beleške" : "Rajka stariji deo pamti kao sažetak"}</span>
                </button>
              )}
            </Fragment>
          ))}

          {active && (
            <>
              <Question question={active.question} showAuthor={showAuthors} userId={user.id} />
              {active.task && <AgentCard task={active.task} isRunning onAction={null} cap={taskCap} />}
              <article className={styles.answer} aria-label="Rajka" aria-busy="true" hidden={active.task !== null && !active.text}>
                {active.text && <Answer text={active.text} isLive />}
                {(!active.text || (active.status !== null && active.status !== "thinking")) && (
                  <Writing
                    label={
                      active.status === "searching" ? active.searching : active.status === "thinking" ? "Razmišlja…" : active.status ? WORKING[active.status] : active.questionId === null && active.question.files.length > 0 ? "Pripremam fajlove…" : active.waiting
                    }
                  />
                )}
              </article>
            </>
          )}
          {isAnsweringElsewhere && lastTask?.status !== "running" && <Writing label="" />}

          {(isUnanswered || problemHere?.isSaved) && (
            <div className={styles.problem} role="alert">
              <p>{problemHere?.isSaved ? problemHere.message : "Na ovo pitanje nema odgovora."}</p>
              {!lastTask && (
                <div className={styles.problemActions}>
                  <button type="button" className={ui.chip} onClick={retry}>
                    <RefreshCw size={18} aria-hidden="true" />
                    Pokušaj ponovo
                  </button>
                  {model.id !== MAIN_MODEL.id && (
                    <button type="button" className={ui.chip} onClick={retryWithMain}>
                      Pređi na {MAIN_MODEL.label}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          {chat?.kind === "main" && !isEmpty && !active && <News channels={channels.filter(({ isUnread }) => isUnread)} />}
          <div className={styles.dockSpace} />
        </div>
      </div>
      {talk && (
        <Talk
          ref={talkHandle}
          above={bottom}
          isDocked={talk.isDocked}
          onDock={dockTalk}
          isBusy={active !== null}
          isWaiting={jobs.some((group) => group.chatId === chatId && group.state !== "done")}
          from={talk.from}
          ask={(question, follow) => void ask("send", question, [], model, null, follow)}
          stop={() => stop?.()}
          thinking={active?.status === "searching" ? "Tražim na internetu…" : active?.status && active.status !== "thinking" ? WORKING[active.status] : "Razmišljam…"}
          onClose={closeTalk}
        >
          {talked && <ChangeNotes changes={talked.changes} />}
        </Talk>
      )}
      </PlannerRefs>
      </OpenHere>

      <div ref={bottom} className={styles.bottom}>
        {isAway && (
          <button type="button" className={styles.down} aria-label="Na dno" title="Na dno" onClick={toBottom}>
            <ArrowDown size={20} aria-hidden="true" />
          </button>
        )}
        {chat?.isIncognito && (
          <div className={styles.incognito}>
            <p>Briše se kad otvoriš drugi chat.</p>
            <button type="button" className={ui.chip} disabled={isStopping} onClick={() => keep(chat.id)}>
              <Bookmark size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        <p role="status" className={ui.srOnly}>
          {isBusy ? "Rajka odgovara." : ""}
        </p>
        {!isMissing && (
          <Composer
            ref={field}
            text={text}
            onText={(next) => {
              setText(next);
              setIsQueued(false); // poruka se još piše
              if (problem && !problem.isSaved) setProblem(null);
            }}
            files={files}
            onAddFiles={(added) => void addFiles(added)}
            onRemoveFile={(file) => {
              if (file.url) URL.revokeObjectURL(file.url);
              setFiles((current) => current.filter(({ key }) => key !== file.key));
            }}
            onDictate={() => {
              stopReading();
              talkHandle.current?.pause();
            }}
            isPreparing={preparing > 0}
            web={webFor(model)}
            onWeb={() => (model.provider === "nvidia" ? setIsWebOpen(true) : setWeb(web === "off" ? "search" : "off"))}
            onWebOff={() => setWeb("off")}
            model={model}
            onModel={() => setIsModelOpen(true)}
            think={think}
            onThink={(next) => choose({ think: next })}
            effort={effort}
            onEffort={() => setIsEffortOpen(true)}
            visuals={visuals}
            onVisuals={(next) => choose({ visuals: next })}
            guide={guide}
            onGuide={(next) => choose({ guide: next })}
            isBusy={isBusy}
            onStop={stop}
            onSend={send}
            isQueued={isQueued && isBusy}
            onQueue={setIsQueued}
            onTalk={startTalk}
            onCancelEdit={
              isEditing
                ? () => {
                    setText(editing.draft);
                    setEditing(null);
                  }
                : null
            }
            error={problemHere && !problemHere.isSaved ? problemHere.message : ""}
          />
        )}
      </div>

      {player}
      {isListOpen && (
        <ChatList
          chats={chats}
          jobs={jobs}
          currentId={chatId}
          onNew={startNew}
          onNewChannel={openNewChannel}
          onOptions={({ id }) => setOptionsId(id)}
          onClose={() => setIsListOpen(false)}
        />
      )}
      {isContextOpen && (
        <ContextSheet
          chatId={chatId}
          memory={memory}
          model={contextModel}
          isChannel={chat?.kind === "channel"}
          canEdit={isOwner}
          onClose={() => setIsContextOpen(false)}
        />
      )}
      {isEffortOpen && effort && (
        <EffortSheet model={model} current={effort} onChoose={(next) => choose({ effort: next })} onClose={() => setIsEffortOpen(false)} />
      )}
      {isWebOpen && (
        <WebSheet
          web={web}
          creditCap={creditCap}
          settings={settings}
          usage={searchUsage}
          onChoose={choose}
          onClose={() => setIsWebOpen(false)}
        />
      )}
      {isModelOpen && (
        <ModelSheet current={model} chatGpt={chatGpt} onChoose={chooseModel} onClose={() => setIsModelOpen(false)} />
      )}
      {options?.kind === "chat" && (
        <ChatSheet
          key={options.id}
          chat={options}
          onConvert={
            mainId
              ? () => {
                  setOptionsId(null);
                  setNewChannel({ from: options, name: "" });
                }
              : null
          }
          onClose={() => setOptionsId(null)}
          onDeleted={() => leaveDeleted(options.id)}
        />
      )}
      {options?.kind === "main" && (
        <MainSheet
          onCleared={() => {
            setOptionsId(null);
            setLive(null);
            setProblem(null);
          }}
          onClose={() => setOptionsId(null)}
        />
      )}
      {(options?.kind === "channel" || newChannel) && (
        <ChannelSheet
          key={options?.id ?? newChannel?.from?.id ?? "nov"}
          from={options ?? newChannel?.from ?? null}
          startName={newChannel?.name}
          onSaved={(id) => {
            const wasOpen = options !== undefined;
            setOptionsId(null);
            setNewChannel(null);
            if (wasOpen) return;
            setIsListOpen(false);
            if (id !== chatId) router.push(`/agent?chat=${id}`);
          }}
          onDeleted={() => leaveDeleted(options!.id)}
          onClose={() => {
            setOptionsId(null);
            setNewChannel(null);
          }}
        />
      )}
      {moving && <MoveSheet message={moving} channels={targets} onClose={() => setMovingId(null)} />}
    </div>
  );
}

function Question({
  id,
  question,
  showAuthor,
  userId,
  children,
}: {
  /** Za dolazak iz pretrage. */
  id?: string;
  question: ShownQuestion;
  showAuthor: boolean;
  userId: string;
  children?: React.ReactNode;
}) {
  return (
    <article id={id} className={styles.question}>
      {showAuthor && <p className={styles.author}>{question.authorId === userId ? "Ti" : question.authorName}</p>}
      {question.files.length > 0 && (
        <ul className={styles.files} aria-label="Prilozi">
          {question.files.map(({ key, name, kind, url }) => (
            <li key={key}>
              {url ? (
                <ChatImage url={url} name={name} />
              ) : (
                <span className={styles.file}>
                  {kind === "video" ? <Film size={18} aria-hidden="true" /> : <FileText size={18} aria-hidden="true" />}
                  <span>{name}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {question.content && <p className={styles.bubble}>{question.content}</p>}
      {children && <div className={styles.actions}>{children}</div>}
    </article>
  );
}

function Writing({ label }: { label: string }) {
  return (
    <p className={styles.writing}>
      <span className={styles.dots} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {label || <span className={ui.srOnly}>Rajka piše</span>}
    </p>
  );
}
