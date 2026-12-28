"use client";

import { ChevronDown, CircleHelp, Ellipsis, Hash, Pin, Plus, Search, Settings, SquarePen, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { chatName, groupChats } from "@/lib/chat-text";
import { countActive, type JobGroup } from "@/lib/jobs-text";
import { plainText } from "@/lib/quick-entry";
import { EMPTY_FILTERS, MIN_QUERY, searchHref } from "@/lib/search";
import type { Chat } from "@/lib/types";
import { MAX_SEARCH } from "@/lib/validation";
import { useApp } from "../AppProvider";
import { RajkaIcon } from "../RajkaIcon";
import ui from "../ui.module.css";
import { useSwipeClose } from "../useSwipeClose";
import { ChannelIcon } from "./ChannelIcon";
import styles from "./chat.module.css";
import { JobList } from "./Jobs";
import { NewChatLink } from "./NewChatLink";
import { PopMenu } from "./PopMenu";

/** Kanali čiji su poslovi rašireni. Pamti se dok se aplikacija ne osveži, jer se lista zatvara posle svakog izbora. */
const opened = new Set<string>();

type Props = {
  chats: Chat[];
  /** Poslovi u pozadini, iz svih kanala. */
  jobs: JobGroup[];
  currentId: string | null;
  onNew: () => void;
  /** null kad su kanali isključeni. */
  onNewChannel: (() => void) | null;
  onOptions: (chat: Chat) => void;
  onClose: () => void;
};

/** „Sve“, kanali i chatovi, u prozoru koji izlazi sa desne strane i zatvara se povlačenjem udesno. */
export function ChatList({ chats: all, jobs: groups, currentId, onNew, onNewChannel, onOptions, onClose }: Props) {
  const { today, user, others } = useApp();
  const router = useRouter();
  // Strana pamti odakle je otvorena, zbog povratka na chat.
  const from = `?chat=${currentId ?? ""}`;
  const ref = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [openIds, setOpenIds] = useState(() => [...opened]);
  const toggleJobs = (id: string) => {
    if (!opened.delete(id)) opened.add(id);
    setOpenIds([...opened]);
  };
  const isPressedOutside = useRef(false);
  useSwipeClose(ref, "right");

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const chats = all.filter(({ isIncognito }) => !isIncognito);
  const wanted = plainText(search).trim();
  const matching = wanted ? chats.filter((chat) => plainText(chatName(chat)).includes(wanted)) : chats;
  const found = matching.filter(({ kind }) => kind === "chat");
  const main = matching.find(({ kind }) => kind === "main");
  const channels = matching.filter(({ kind }) => kind === "channel");
  const sharedNote = (chat: Chat) => {
    if (chat.isPrivate) return null;
    return chat.ownerId === user.id ? `Vidi i ${others.join(", ")}` : `Deli ${chat.ownerName}`;
  };

  /** „Sve“ ili kanal. */
  const talkRow = (talk: Chat) => {
    const isUnread = talk.isUnread && talk.id !== currentId;
    const jobs = groups.filter(({ chatId }) => chatId === talk.id).flatMap((group) => group.jobs);
    const working = countActive(jobs);
    const isOpen = jobs.length > 0 && openIds.includes(talk.id);
    return (
      <li key={talk.id} className={styles.talkRow} data-current={talk.id === currentId || undefined}>
        <Link
          href={`/agent?chat=${talk.id}`}
          prefetch={false}
          className={styles.talk}
          data-unread={isUnread || undefined}
          aria-current={talk.id === currentId ? "page" : undefined}
          onClick={onClose}
        >
          <span className={styles.talkIcon} data-unread={isUnread || undefined}>
            {talk.kind === "main" ? <RajkaIcon size={22} aria-hidden="true" /> : <ChannelIcon icon={talk.icon} />}
          </span>
          <span className={styles.talkText}>
            <span className={styles.rowName}>
              {talk.isPinned && <Pin size={14} aria-label="Zakačeno" />}
              <span>{talk.title}</span>
              {!talk.isPrivate && <Users size={14} aria-label={sharedNote(talk) ?? undefined} />}
              {isUnread && <span className={ui.srOnly}>Ima novih poruka</span>}
            </span>
            <small>
              <span>{talk.isAnswering ? "Rajka odgovara…" : working || talk.preview || (talk.kind === "main" ? "Razgovor o svemu" : "Još nema poruka")}</span>
            </small>
          </span>
        </Link>
        {jobs.length > 0 && (
          <button
            type="button"
            className={`${ui.iconButton} ${styles.unfold}`}
            aria-expanded={isOpen}
            aria-controls={`poslovi-${talk.id}`}
            aria-label={`Poslovi: ${talk.title}`}
            title="Poslovi"
            onClick={() => toggleJobs(talk.id)}
          >
            <ChevronDown size={20} aria-hidden="true" />
          </button>
        )}
        {talk.ownerId === user.id && talk.kind === "channel" && (
          <button
            type="button"
            className={ui.iconButton}
            aria-haspopup="dialog"
            aria-label={`Podešavanja kanala: ${talk.title}`}
            title="Naziv, ikonica, opis i brisanje"
            onClick={() => onOptions(talk)}
          >
            <Ellipsis size={20} aria-hidden="true" />
          </button>
        )}
        {isOpen && <JobList id={`poslovi-${talk.id}`} name={talk.title} jobs={jobs} onOpen={onClose} />}
      </li>
    );
  };

  return (
    <dialog
      ref={ref}
      className={styles.drawer}
      aria-label="Razgovori"
      onClose={() => {
        // U razvoju React dva puta pokreće efekat, pa „close“ može da stigne i dok je prozor otvoren.
        if (!ref.current?.open) onClose();
      }}
      onPointerDown={(event) => {
        isPressedOutside.current = event.target === ref.current;
      }}
      onClick={(event) => {
        if (event.target === ref.current && isPressedOutside.current) ref.current?.close();
      }}
    >
      <div className={styles.drawerBody}>
        <header className={styles.drawerHeader}>
          {isSearching ? (
            <input
              type="text"
              enterKeyHint="search"
              autoFocus
              className={ui.input}
              aria-label="Pretraži razgovore po imenu"
              placeholder="Pretraži razgovore"
              autoComplete="off"
              maxLength={MAX_SEARCH}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          ) : (
            <h2>
              Rajka zna <span aria-hidden="true">😉</span>
            </h2>
          )}
          {(chats.length > 0 || isSearching) && (
            <button
              type="button"
              className={ui.iconButton}
              aria-label={isSearching ? "Zatvori pretragu" : "Pretraži razgovore"}
              title={isSearching ? "Zatvori pretragu" : "Pretraži razgovore"}
              onClick={() => {
                setIsSearching(!isSearching);
                setSearch("");
              }}
            >
              {isSearching ? <X size={24} aria-hidden="true" /> : <Search size={22} aria-hidden="true" />}
            </button>
          )}
        </header>
        <div className={styles.drawerList}>
          {wanted && matching.length === 0 && <p className={ui.muted}>Nema razgovora sa tim imenom.</p>}
          {search.trim().length >= MIN_QUERY && (
            <Link href={searchHref(search.trim(), EMPTY_FILTERS, "rajka")} className={styles.searchInside} onClick={onClose}>
              <Search size={18} aria-hidden="true" />
              <span>Traži „{search.trim()}“ i u porukama</span>
            </Link>
          )}
          {main && <ul>{talkRow(main)}</ul>}
          {onNewChannel && (channels.length > 0 || !wanted) && (
            <section>
              <div className={styles.listHeading}>
                <h3>Kanali</h3>
                <button type="button" className={ui.iconButton} aria-haspopup="dialog" aria-label="Nov kanal" title="Nov kanal" onClick={onNewChannel}>
                  <Plus size={20} aria-hidden="true" />
                </button>
              </div>
              {channels.length > 0 ? <ul>{channels.map(talkRow)}</ul> : <p className={ui.muted}>Kanal je stalan razgovor o jednoj temi, npr. Kuća ili Ispit.</p>}
            </section>
          )}
          {groupChats(found, today).map((group) => (
            <section key={group.title}>
              <h3>{group.title}</h3>
              <ul>
                {group.chats.map((chat) => {
                  const note = sharedNote(chat);
                  return (
                    <li key={chat.id} data-current={chat.id === currentId || undefined}>
                      <Link
                        href={`/agent?chat=${chat.id}`}
                        prefetch={false}
                        aria-current={chat.id === currentId ? "page" : undefined}
                        onClick={onClose}
                      >
                        <span className={styles.rowName}>
                          {chat.isPinned && <Pin size={14} aria-label="Zakačeno" />}
                          <span>{chatName(chat)}</span>
                        </span>
                        {(note || chat.isAnswering) && (
                          <small>
                            {note && <Users size={14} aria-hidden="true" />}
                            {chat.isAnswering ? "Rajka odgovara…" : note}
                          </small>
                        )}
                      </Link>
                      {chat.ownerId === user.id && (
                        <button
                          type="button"
                          className={ui.iconButton}
                          aria-haspopup="dialog"
                          aria-label={`Podešavanja chata: ${chatName(chat)}`}
                          title="Ime, kačenje na vrh, privatnost i brisanje"
                          onClick={() => onOptions(chat)}
                        >
                          <Ellipsis size={20} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        <div className={styles.listActions}>
          <PopMenu
            className={styles.more}
            iconSize={22}
            align="right"
            items={[
              ...(onNewChannel ? [{ name: "Nov kanal", Icon: Hash, onSelect: onNewChannel }] : []),
              { name: "Pomoć", Icon: CircleHelp, onSelect: () => router.push(`/agent/pomoc${from}`) },
              { name: "Podešavanja", Icon: Settings, onSelect: () => router.push(`/podesavanja/rajka${from}`) },
            ]}
          />
          <NewChatLink className={`button ${styles.newChat}`} onNew={onNew} onNewChannel={onNewChannel}>
            <SquarePen size={20} aria-hidden="true" />
            Chat
          </NewChatLink>
        </div>
        {/* Prstom se zatvara povlačenjem ili dodirom pored, a ovo je za čitač ekrana. */}
        <button type="button" className={ui.srOnly} onClick={() => ref.current?.close()}>
          Zatvori spisak chatova
        </button>
      </div>
    </dialog>
  );
}
