"use client";

import { ChevronRight, CornerUpRight, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { clearMain, keepHere, moveToChannel } from "@/actions/channels";
import type { Chat, ChatMessage } from "@/lib/types";
import { useAction, useApp } from "../AppProvider";
import { ConfirmButton } from "../fields";
import { RajkaIcon } from "../RajkaIcon";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import { ChannelIcon } from "./ChannelIcon";
import styles from "./channels.module.css";
import memory from "./memory.module.css";

/** Red koji vodi u kanal, sa poslednjom porukom. */
export function ChannelCard({ channel }: { channel: Chat }) {
  return (
    <Link href={`/agent?chat=${channel.id}`} prefetch={false} className={styles.card}>
      <span className={styles.round}>
        <ChannelIcon icon={channel.icon} />
      </span>
      <span>
        <strong>{channel.title}</strong>
        <small>{channel.preview}</small>
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </Link>
  );
}

/** U „Sve“, na kraju razgovora: kanali u kojima ima nečeg novog. */
export function News({ channels }: { channels: Chat[] }) {
  if (channels.length === 0) return null;
  return (
    <section className={styles.news}>
      <h2>Novo u kanalima</h2>
      {channels.map((channel) => (
        <ChannelCard key={channel.id} channel={channel} />
      ))}
    </section>
  );
}

const MAX_SHOWN = 4;

/** Prazno „Sve“: čemu služi i odakle da se krene. */
export function EmptyMain({ channels, onNew }: { channels: Chat[]; onNew: () => void }) {
  return (
    <div className={styles.start}>
      <span className={styles.large}>
        <RajkaIcon size={40} aria-hidden="true" />
      </span>
      <h2>Ovde ide sve</h2>
      <p>Jedan razgovor za sve što ti padne na pamet. Rajka odavde vidi i tvoje kanale i chatove, pa može da ih poveže.</p>
      {channels.slice(0, MAX_SHOWN).map((channel) => (
        <ChannelCard key={channel.id} channel={channel} />
      ))}
      <button type="button" className={ui.chip} aria-haspopup="dialog" onClick={onNew}>
        <Plus size={18} aria-hidden="true" />
        Nov kanal
      </button>
    </div>
  );
}

/** Na vrhu kanala: šta je o njemu upisano. */
export function ChannelIntro({ channel, isEmpty, canEdit, onEdit }: { channel: Chat; isEmpty: boolean; canEdit: boolean; onEdit: () => void }) {
  if (!isEmpty && !channel.purpose) return null;
  if (isEmpty) {
    return (
      <div className={styles.start}>
        <span className={styles.large}>
          <ChannelIcon icon={channel.icon} size={32} />
        </span>
        <h2>{channel.title}</h2>
        <p>{channel.purpose || "Piši ovde sve o ovoj temi. Rajka vodi beleške kanala i seća ih se i u „Sve“."}</p>
        {canEdit && (
          <button type="button" className={ui.chip} aria-haspopup="dialog" onClick={onEdit}>
            <Pencil size={18} aria-hidden="true" />
            {channel.purpose ? "Izmeni" : "Reci Rajki o čemu je"}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className={styles.purpose}>
      <p>{channel.purpose}</p>
      {canEdit && (
        <button type="button" className={ui.iconButton} aria-haspopup="dialog" aria-label="Izmeni opis kanala" title="Izmeni opis kanala" onClick={onEdit}>
          <Pencil size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function useMove() {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const move = (answerId: string, { id, name }: { id: string; name: string }, onDone?: () => void) =>
    run(() => moveToChannel(answerId, id), {
      onSuccess: () => {
        onDone?.();
        showToast({ message: `Premešteno u kanal ${name}.` });
      },
    });
  return { pending, run, move };
}

/** Ispod odgovora iz „Sve“, kad pitanje liči na temu nekog kanala. */
export function FitNote({ message, channels, isBusy }: { message: ChatMessage; channels: Chat[]; isBusy: boolean }) {
  const { others } = useApp();
  const { pending, run, move } = useMove();
  const { id, fits } = message;
  if (!fits) return null;
  const isShared = channels.find((channel) => channel.id === fits.id)?.isPrivate === false;
  return (
    <ul className={memory.notes}>
      <li data-waiting="">
        <CornerUpRight size={16} aria-hidden="true" />
        <span>
          Ovo liči na kanal <strong>{fits.name}</strong>.{isShared && ` Vidi ga i ${others.join(", ")}.`}
        </span>
        <div>
          <button type="button" className={ui.chip} disabled={pending} onClick={() => run(() => keepHere(id))}>
            Ostavi ovde
          </button>
          <button type="button" className={ui.chip} data-main="" disabled={pending || isBusy} onClick={() => move(id, fits)}>
            Premesti
          </button>
        </div>
      </li>
    </ul>
  );
}

/** Izbor kanala u koji prelaze pitanje i odgovor. */
export function MoveSheet({ message, channels, onClose }: { message: ChatMessage; channels: Chat[]; onClose: () => void }) {
  const { others } = useApp();
  const { pending, move } = useMove();
  return (
    <Sheet title="Premesti u kanal" isDirty={false} onClose={onClose}>
      <p className={ui.muted}>Prelaze ovaj odgovor i pitanje ispred njega.</p>
      <ul className={styles.choices}>
        {channels.map((channel) => (
          <li key={channel.id}>
            <button type="button" className={styles.card} disabled={pending} onClick={() => move(message.id, { id: channel.id, name: channel.title }, onClose)}>
              <span className={styles.round}>
                <ChannelIcon icon={channel.icon} />
              </span>
              <span>
                <strong>{channel.title}</strong>
                {!channel.isPrivate && <small>Vidi i {others.join(", ") || "drugi nalog"}</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** „Sve“ se ne briše i ne deli, ali može da se isprazni. */
export function MainSheet({ onCleared, onClose }: { onCleared: () => void; onClose: () => void }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  return (
    <Sheet title="Sve" isDirty={false} onClose={onClose}>
      <div className={ui.form}>
        <p className={ui.muted}>Glavni razgovor vidiš samo ti. Kad postane dugačak, Rajka stariji deo pamti kao sažetak, a ti i dalje vidiš sve poruke.</p>
        <div className={ui.buttonRow}>
          <ConfirmButton
            label="Isprazni"
            confirmLabel="Obriši sve poruke?"
            hint="Briše sve poruke iz „Sve“. Kanali, chatovi i ono što Rajka pamti o tebi ostaju."
            disabled={pending}
            onConfirm={() =>
              run(() => clearMain(), {
                onSuccess: () => {
                  onCleared();
                  showToast({ message: "„Sve“ je ispražnjeno." });
                },
              })
            }
          />
        </div>
      </div>
    </Sheet>
  );
}
