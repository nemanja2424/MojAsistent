"use client";

import { Ellipsis, Pin, SquarePen, Users, X } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { chatName, groupChats } from "@/lib/chat-text";
import { plainText } from "@/lib/quick-entry";
import type { Chat } from "@/lib/types";
import { MAX_SEARCH } from "@/lib/validation";
import { useApp } from "../AppProvider";
import ui from "../ui.module.css";
import { useSwipeClose } from "../useSwipeClose";
import styles from "./chat.module.css";

type Props = {
  chats: Chat[];
  currentId: string | null;
  onNew: () => void;
  onOptions: (chat: Chat) => void;
  onClose: () => void;
};

/** Svi chatovi, u prozoru koji izlazi sa desne strane i zatvara se povlačenjem udesno. */
export function ChatList({ chats, currentId, onNew, onOptions, onClose }: Props) {
  const { today, user, others } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const isPressedOutside = useRef(false);
  useSwipeClose(ref, "right");

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const wanted = plainText(search).trim();
  const found = wanted ? chats.filter((chat) => plainText(chatName(chat)).includes(wanted)) : chats;
  const sharedNote = (chat: Chat) => {
    if (chat.isPrivate) return null;
    return chat.ownerId === user.id ? `Vidi i ${others.join(", ")}` : `Deli ${chat.ownerName}`;
  };

  return (
    <dialog
      ref={ref}
      className={styles.drawer}
      aria-label="Chatovi"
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
          <h2>Chatovi</h2>
          <button
            type="button"
            className={ui.iconButton}
            aria-label="Zatvori"
            title="Zatvori"
            onClick={() => ref.current?.close()}
          >
            <X size={24} aria-hidden="true" />
          </button>
        </header>
        <Link href="/agent" className={ui.chip} onClick={onNew}>
          <SquarePen size={18} aria-hidden="true" />
          Novi chat
        </Link>
        {chats.length > 0 && (
          <input
            type="search"
            className={ui.input}
            aria-label="Pretraži chatove po imenu"
            placeholder="Pretraži chatove"
            autoComplete="off"
            maxLength={MAX_SEARCH}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        )}
        <div className={styles.drawerList}>
          {found.length === 0 && (
            <p className={ui.muted}>{wanted ? "Nema chata sa tim imenom." : "Ovde će stajati tvoji chatovi."}</p>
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
      </div>
    </dialog>
  );
}
