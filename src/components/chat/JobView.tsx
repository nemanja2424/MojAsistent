"use client";

import { ChevronDown, FileText, ListChecks, Pencil, RefreshCw, Search, Square, Telescope, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { cancelJob, retryJob } from "@/actions/jobs";
import { formatDuration } from "@/lib/answer-info";
import { describeJob, isActive, type JobDetails, type JobStep } from "@/lib/jobs-text";
import { listSources, siteName } from "@/lib/sources";
import { withoutVisuals } from "@/lib/visuals";
import { useAction, useApp } from "../AppProvider";
import ui from "../ui.module.css";
import agent from "./agent.module.css";
import { JobIcon } from "./Jobs";
import styles from "./jobs.module.css";
import { CopyButton, Markdown } from "./Markdown";
import { Sources } from "./Sources";
import { useRefresh } from "./useRefresh";
import { Answer } from "./visuals/Answer";

const STEP_ICONS: Record<JobStep["kind"], LucideIcon> = { start: ListChecks, search: Search, read: FileText, look: Telescope, write: Pencil };
const STEP_NAMES: Partial<Record<JobStep["kind"], string>> = { search: "Traži: ", read: "Čita: " };
const describeStep = ({ kind, text }: JobStep) => `${STEP_NAMES[kind] ?? ""}${kind === "read" && URL.canParse(text) ? siteName(text) : text}`;

/** Od ovoliko znakova zadatak je prvo skraćen. */
const LONG_TASK = 420;

function Task({ text }: { text: string }) {
  const [isOpen, setIsOpen] = useState(text.length <= LONG_TASK);
  return (
    <section className={styles.block}>
      <h2>Šta treba da se uradi</h2>
      <div className={styles.task} data-cut={!isOpen || undefined}>
        <Markdown text={text} />
      </div>
      {!isOpen && (
        <button type="button" className={styles.more} onClick={() => setIsOpen(true)}>
          Prikaži ceo zadatak
        </button>
      )}
    </section>
  );
}

/** Jedan posao: zadatak, koraci i rezultat. Ovde se ne piše, nego samo gleda, zaustavlja ili pokreće ponovo. */
export function JobView({ job }: { job: JobDetails }) {
  const { today } = useApp();
  const { pending, run } = useAction();
  const { id, state, steps, result, problem, sources, model, totalMs } = job;
  const isRunning = state === "running";
  const isOpen = isActive(job);
  useRefresh(isOpen ? 2500 : null);
  const about = state === "done" ? [model, totalMs !== null && formatDuration(totalMs)].filter(Boolean).join(" · ") : "";

  return (
    <div className={styles.view}>
      <div className={styles.status}>
        <JobIcon state={state} size={22} />
        <p role="status">
          <strong>{state === "done" ? `Gotovo ${describeJob(job, today)}` : describeJob(job, today)}</strong>
          {about && <small>{about}</small>}
        </p>
        {(isRunning || state === "waiting") && (
          <button type="button" className={ui.chip} disabled={pending} onClick={() => run(() => cancelJob(id))}>
            <Square size={16} aria-hidden="true" />
            Zaustavi
          </button>
        )}
        {(state === "failed" || state === "stopped") && (
          <button type="button" className={ui.chip} disabled={pending} onClick={() => run(() => retryJob(id))}>
            <RefreshCw size={18} aria-hidden="true" />
            Pokušaj ponovo
          </button>
        )}
      </div>
      {problem && <p className={styles.problem}>{problem}</p>}

      <Task text={job.task} />

      {steps.length > 0 && (
        // Dok radi stoje otvoreni, a uz gotov rezultat su samo na dodir.
        <details key={isOpen ? "radi" : "gotov"} className={styles.block} open={isOpen}>
          <summary>
            <h2>Koraci</h2>
            <span>{steps.length}</span>
            <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <ol className={agent.steps}>
            {steps.map((step, index) => {
              const Icon = STEP_ICONS[step.kind];
              return (
                <li key={index} data-state={isRunning && index === steps.length - 1 ? "running" : "done"}>
                  <Icon size={18} aria-hidden="true" />
                  <div>
                    <p>{describeStep(step)}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </details>
      )}

      {result && (
        <section className={styles.block} aria-busy={isRunning}>
          <h2>{isRunning ? "Rezultat nastaje…" : state === "done" ? "Rezultat" : "Dokle je stigao"}</h2>
          <Answer text={result} isLive={isRunning} />
          {!isRunning && (
            <div className={styles.actions}>
              <CopyButton label="Kopiraj rezultat" getText={() => withoutVisuals(result) + listSources(sources)} />
              <Sources sources={sources} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
