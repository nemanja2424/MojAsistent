"use client";

import { ChevronRight, CircleAlert, CircleCheck, CircleStop, Clock, ListChecks, LoaderCircle, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { describeJob, sortJobs, type JobGroup, type JobRow, type JobState } from "@/lib/jobs-text";
import type { ChatMessage } from "@/lib/types";
import { useApp } from "../AppProvider";
import { Answer } from "./visuals/Answer";
import styles from "./jobs.module.css";

const ICONS: Record<JobState, LucideIcon> = {
  waiting: Clock, running: LoaderCircle, done: CircleCheck, failed: CircleAlert, stopped: CircleStop,
};

export function JobIcon({ state, size = 18 }: { state: JobState; size?: number }) {
  const Icon = ICONS[state];
  return <Icon size={size} className={styles.icon} data-state={state} aria-hidden="true" />;
}

/** Red koji otvara posao. */
function JobLink({ job, onOpen, hasArrow = false }: { job: JobRow; onOpen?: () => void; hasArrow?: boolean }) {
  const { today } = useApp();
  return (
    <Link href={`/agent/posao/${job.id}`} prefetch={false} className={styles.job} onClick={onOpen}>
      <JobIcon state={job.state} />
      <span>{job.title}</span>
      <small data-state={job.state}>{describeJob(job, today)}</small>
      {hasArrow && <ChevronRight size={16} aria-hidden="true" />}
    </Link>
  );
}

/** Ispod odgovora u kome je Rajka zadala posao. */
export function JobsCard({ group: { jobs } }: { group: JobGroup }) {
  const done = jobs.filter((job) => job.state === "done").length;
  return (
    <section className={styles.card} aria-label="Poslovi">
      <header>
        <h3>U pozadini</h3>
        {jobs.length > 1 && <span>{`gotovo ${done} od ${jobs.length}`}</span>}
      </header>
      <ul>
        {jobs.map((job) => (
          <li key={job.id}>
            <JobLink job={job} hasArrow />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Iznad sažetka koji je Rajka napisala sama. Naziv otvara posao. */
export function FinishedJobs({ group }: { group: JobGroup | undefined }) {
  return (
    <p className={styles.after}>
      <ListChecks size={16} aria-hidden="true" />
      <span>
        {group ? "Završeno: " : "Završeno u pozadini"}
        {group?.jobs.map(({ id, title }, index) => (
          <Fragment key={id}>
            {index > 0 && ", "}
            <Link href={`/agent/posao/${id}`} prefetch={false}>
              {title}
            </Link>
          </Fragment>
        ))}
      </span>
    </p>
  );
}

/** Ispod sažetka: ceo rezultat svakog posla. */
export function JobResults({ results }: Pick<ChatMessage, "results">) {
  return results.map(({ id, title, text }) => (
    <section key={id} className={styles.whole} aria-label={title}>
      {results.length > 1 && <h3>{title}</h3>}
      <Answer text={text} />
    </section>
  ));
}

/** Koliko se završenih vidi odmah. */
const SHOWN_PAST = 3;

/** Poslovi jednog kanala, kad se on raširi u listi: prvo ono što traje, pa završeno. */
export function JobList({ jobs, id, name, onOpen }: { jobs: JobRow[]; id: string; name: string; onOpen: () => void }) {
  const [showsAll, setShowsAll] = useState(false);
  const { active, past } = sortJobs(jobs);
  const shown = [...active, ...(showsAll ? past : past.slice(0, SHOWN_PAST))];
  const hidden = active.length + past.length - shown.length;
  return (
    <div id={id} className={styles.list}>
      <ul aria-label={`Poslovi: ${name}`}>
        {shown.map((job) => (
          <li key={job.id}>
            <JobLink job={job} onOpen={onOpen} />
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button type="button" onClick={() => setShowsAll(true)}>
          Prikaži ranije ({hidden})
        </button>
      )}
    </div>
  );
}
