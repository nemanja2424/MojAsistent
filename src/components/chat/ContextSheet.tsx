"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { saveSummary } from "@/actions/chats";
import { CONTEXT_LIMIT, MAX_SUMMARY, SUMMARIZE_AT } from "@/lib/chat-memory";
import { formatCount } from "@/lib/format";
import type { ChatMemory } from "@/lib/types";
import { useAction } from "../AppProvider";
import { Sheet } from "../Sheet";
import ui from "../ui.module.css";
import styles from "./chat.module.css";
import { Markdown } from "./Markdown";

export const contextPercent = (tokens: number) => Math.min(100, Math.round((tokens / CONTEXT_LIMIT) * 100));

function describe(tokens: number): string {
  if (tokens >= CONTEXT_LIMIT) {
    return "Sažimanje kasni. Pokušava se ponovo posle svakog odgovora, a dotle odgovori mogu da budu sporiji.";
  }
  if (tokens >= SUMMARIZE_AT) return "Rajka sažima stariji deo razgovora. To traje oko minut, a ti možeš da nastaviš.";
  return "Na 80% Rajka sažme stariji deo razgovora i nastavi dalje. Ti i dalje vidiš sve poruke.";
}

/** Popunjenost konteksta i ono što Rajka pamti iz starijeg dela razgovora. */
export function ContextSheet({
  chatId,
  memory,
  canEdit,
  onClose,
}: {
  chatId: string | null;
  memory: ChatMemory | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { pending, run } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { tokens, summary } = memory ?? { tokens: 0, summary: "" };
  const percent = contextPercent(tokens);

  return (
    <Sheet title="Kontekst" isDirty={draft !== null && draft !== summary} onClose={onClose}>
      <div className={ui.form}>
        <div>
          <div className={styles.meterText}>
            <strong>Popunjeno {percent}%</strong>
            <span>
              {formatCount(tokens)} od {formatCount(CONTEXT_LIMIT)} tokena
            </span>
          </div>
          <div className={styles.meter} aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
          </div>
          <p className={styles.hint}>{describe(tokens)}</p>
        </div>
        {summary && draft === null && (
          <section>
            <div className={styles.summaryHeader}>
              <h3>Šta Rajka pamti iz starijeg dela</h3>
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
