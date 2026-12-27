"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { saveSummary } from "@/actions/chats";
import { MAX_SUMMARY, summarizeAt } from "@/lib/chat-memory";
import { GPT_SUMMARIZER, MAIN_MODEL, type ChatModel } from "@/lib/chat-models";
import { formatCount } from "@/lib/format";
import type { ChatMemory } from "@/lib/types";
import { useAction } from "../AppProvider";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import styles from "./chat.module.css";
import { Markdown } from "./Markdown";

const contextPercent = (tokens: number, { contextLimit }: ChatModel) => Math.min(100, Math.round((tokens / contextLimit) * 100));

/** Krug koji pokazuje popunjenost i otvara prozor sa detaljima. */
export function ContextButton({ tokens, model, onClick }: { tokens: number; model: ChatModel; onClick: () => void }) {
  const percent = contextPercent(tokens, model);
  return (
    <button
      type="button"
      className={ui.iconButton}
      aria-haspopup="dialog"
      aria-label={`Kontekst, popunjeno ${percent}%`}
      title={`Kontekst: popunjeno ${percent}%`}
      onClick={onClick}
    >
      <svg className={styles.ring} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        {percent > 0 && <circle cx="12" cy="12" r="9" pathLength={100} strokeDasharray={`${percent} 100`} />}
      </svg>
    </button>
  );
}

function describe(tokens: number, { contextLimit }: ChatModel): string {
  if (tokens >= contextLimit) {
    return "Razgovor je veći od granice za ovaj model. Stariji deo se sažima posle sledećeg odgovora, a ti i dalje vidiš sve poruke.";
  }
  if (tokens >= summarizeAt(contextLimit)) return "Stariji deo se sažima odmah posle odgovora. To traje oko minut, a ti možeš da nastaviš.";
  return "Na 80% se stariji deo razgovora sažme i ide se dalje. Ti i dalje vidiš sve poruke.";
}

/** Popunjenost konteksta i ono što Rajka pamti iz starijeg dela razgovora. */
export function ContextSheet({
  chatId,
  memory,
  model,
  isChannel,
  canEdit,
  onClose,
}: {
  chatId: string | null;
  memory: ChatMemory | null;
  model: ChatModel;
  /** U kanalu su to beleške o celom kanalu. */
  isChannel: boolean;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { pending, run } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { tokens, summary } = memory ?? { tokens: 0, summary: "" };
  const percent = contextPercent(tokens, model);

  return (
    <Sheet title={isChannel ? "Beleške kanala" : "Kontekst"} isDirty={draft !== null && draft !== summary} onClose={onClose}>
      <div className={ui.form}>
        <div>
          <div className={styles.meterText}>
            <strong>Popunjeno {percent}%</strong>
            <span>
              {formatCount(tokens)} od {formatCount(model.contextLimit)} tokena
            </span>
          </div>
          <div className={styles.meter} aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
          </div>
          <p className={styles.hint}>{describe(tokens, model)}</p>
          <p className={styles.hint}>
            Granica je za {model.name}. {isChannel ? "Beleške" : "Sažetak"} pravi {model.provider === "chatgpt" ? GPT_SUMMARIZER.name : MAIN_MODEL.name}.
          </p>
        </div>
        {isChannel && !summary && <p className={styles.hint}>Još ništa. Rajka ih dopunjava posle odgovora i koristi ih i u „Sve“.</p>}
        {summary && draft === null && (
          <section>
            <div className={styles.summaryHeader}>
              <h3>{isChannel ? "Šta je Rajka zapisala" : "Šta Rajka pamti iz starijeg dela"}</h3>
              {canEdit && (
                <button
                  type="button"
                  className={ui.iconButton}
                  aria-label="Ispravi sažetak"
                  title="Ispravi sažetak"
                  onClick={() => setDraft(summary)}
                >
                  <Pencil size={18} aria-hidden="true" />
                </button>
              )}
            </div>
            <Markdown text={summary} />
          </section>
        )}
      </div>
      {draft !== null && (
        <form
          className={ui.form}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (pending || !chatId) return;
            setError("");
            run(() => saveSummary(chatId, draft), { onError: setError, onSuccess: () => setDraft(null) });
          }}
        >
          <textarea
            className={ui.input}
            aria-label="Šta Rajka pamti iz starijeg dela"
            aria-describedby="summary-error"
            rows={14}
            maxLength={MAX_SUMMARY}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className={ui.saveBar}>
            <p id="summary-error" role="alert" className={ui.error}>
              {error}
            </p>
            <button type="submit" className="button" disabled={pending}>
              {pending ? "Čuvam…" : "Sačuvaj"}
            </button>
            <button type="button" className="button secondary" disabled={pending} onClick={() => setDraft(null)}>
              Odustani
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
