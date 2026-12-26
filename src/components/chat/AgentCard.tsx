"use client";

import {
  Calculator, Check, ChevronDown, CircleAlert, FileText, Filter, ListChecks, Pencil, Play, Plus, Search, ShieldCheck, Table2,
  type LucideIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { addAgentTodos } from "@/actions/agent";
import { SPARE, type AgentAction, type AgentRow, type AgentStep, type AgentTask } from "@/lib/agent-state";
import { formatCount } from "@/lib/format";
import { siteName } from "@/lib/sources";
import { useAction } from "../AppProvider";
import { RajkaIcon } from "../RajkaIcon";
import ui from "../ui.module.css";
import styles from "./agent.module.css";

const STEP_ICONS: Record<AgentStep["kind"], LucideIcon> = {
  plan: ListChecks, search: Search, read: FileText, fill: Table2, choose: Filter, check: ShieldCheck, calculate: Calculator, write: Pencil,
};

type Props = {
  task: AgentTask;
  /** Agent upravo radi. */
  isRunning: boolean;
  /** null kad više ne može da se nastavi, jer je posle toga postavljeno novo pitanje. */
  onAction: ((action: AgentAction) => void) | null;
  /** Koliko kredita dozvoljava klizač u meniju globusa. */
  cap: number;
};

const action = (type: AgentAction["type"], more: Partial<AgentAction> = {}): AgentAction => ({ type, text: "", dropped: [], added: [], ...more });

function Steps({ steps }: { steps: AgentStep[] }) {
  return (
    <ol className={styles.steps}>
      {steps.map(({ kind, text, detail, state }, index) => {
        const Icon = state === "failed" ? CircleAlert : STEP_ICONS[kind];
        return (
          <li key={index} data-state={state}>
            <Icon size={18} aria-hidden="true" />
            <div>
              <p>{text}</p>
              {detail && <p>{detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Credits({ credits, limit }: { credits: number; limit: number }) {
  return (
    <div className={styles.credits}>
      <p>
        Potrošeno <strong>{formatCount(credits)}</strong> od {formatCount(limit)} kredita
      </p>
      <div aria-hidden="true">
        <div style={{ width: `${limit > 0 ? Math.min(100, (credits / limit) * 100) : 0}%` }} />
      </div>
    </div>
  );
}

/** Plan pre početka. Menja se rečenicom, a ne popunjavanjem polja. */
function PlanView({ task: { state }, cap, onAction }: { task: AgentTask; cap: number; onAction: NonNullable<Props["onAction"]> }) {
  const [isEditing, setIsEditing] = useState(false);
  const [change, setChange] = useState("");
  const id = useId();
  return (
    <>
      <p>{state.goal}</p>
      <ol className={styles.plan}>
        {state.plan.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      {state.kind === "list" && (
        <div>
          <h4>Za svaku stavku tražim</h4>
          <ul className={styles.columns}>
            {state.columns.map((column) => (
              <li key={column}>{column}</li>
            ))}
          </ul>
        </div>
      )}
      <p className={styles.muted}>
        {state.kind === "list" && (state.canExceed ? `Cilj: bar ${state.target}, a više ako ima dobrih i ostane kredita. ` : `Traženi broj stavki: ${state.target}. `)}
        Najviše {formatCount(cap)} kredita. Granicu menjaš u meniju globusa.
      </p>
      {isEditing ? (
        <form
          className={styles.change}
          onSubmit={(event) => {
            event.preventDefault();
            if (change.trim()) onAction(action("replan", { text: change.trim() }));
          }}
        >
          <label htmlFor={id}>Šta da promenim u planu?</label>
          <textarea
            id={id}
            className={ui.input}
            rows={2}
            maxLength={1000}
            autoFocus
            placeholder="Npr. samo Beograd, i dodaj ime vlasnika"
            value={change}
            onChange={(event) => setChange(event.target.value)}
          />
          <div className={styles.buttons}>
            <button type="submit" className="button" disabled={!change.trim()}>
              Promeni plan
            </button>
            <button type="button" className="button secondary" onClick={() => setIsEditing(false)}>
              Odustani
            </button>
          </div>
        </form>
      ) : (
        <div className={styles.buttons}>
          <button type="button" className="button" onClick={() => onAction(action("go"))}>
            <Play size={18} aria-hidden="true" />
            Kreni
          </button>
          <button type="button" className="button secondary" onClick={() => setIsEditing(true)}>
            <Pencil size={18} aria-hidden="true" />
            Izmeni
          </button>
        </div>
      )}
    </>
  );
}

const about = (row: AgentRow) => [row.site && siteName(row.site), ...row.values].filter(Boolean).slice(0, 4).join(" · ");

/** Spisak pre skupljeg dela posla: ostaje samo ono što je štiklirano. */
function ReviewView({ task: { state }, onAction }: { task: AgentTask; onAction: NonNullable<Props["onAction"]> }) {
  const [dropped, setDropped] = useState(() => new Set(state.rows.filter(({ isDropped }) => isDropped).map(({ id }) => id)));
  const [added, setAdded] = useState<string[]>([]);
  const [name, setName] = useState("");
  const id = useId();
  const kept = state.rows.length - dropped.size + added.length;
  const choice = { dropped: [...dropped], added };
  const toggle = (rowId: number) =>
    setDropped((current) => {
      const next = new Set(current);
      if (!next.delete(rowId)) next.add(rowId);
      return next;
    });
  return (
    <>
      <p>
        {state.canExceed
          ? "Poređane su od najbolje. Skini one koje ne vrede, a u ostale ulazim redom dok ima kredita."
          : "Našla sam ove stavke. Ostavi one koje vrede, pa u svaku ulazim posebno."}
      </p>
      <ul className={styles.checks}>
        {state.rows.map((row) => (
          <li key={row.id}>
            <label>
              <input type="checkbox" checked={!dropped.has(row.id)} onChange={() => toggle(row.id)} />
              <span>
                <strong>{row.name}</strong>
                {about(row) && <span>{about(row)}</span>}
                {row.reason && <span className={styles.reason}>{row.reason === SPARE ? "Rezerva, preko traženog broja" : `Predlažem da se izbaci: ${row.reason}`}</span>}
              </span>
            </label>
          </li>
        ))}
        {added.map((item) => (
          <li key={item}>
            <label>
              <input type="checkbox" checked onChange={() => setAdded((current) => current.filter((other) => other !== item))} />
              <span>
                <strong>{item}</strong>
                <span>dodaješ ti</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <form
        className={styles.add}
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (next && !added.includes(next)) setAdded((current) => [...current, next]);
          setName("");
        }}
      >
        <label htmlFor={id} className={ui.srOnly}>
          Dodaj svoju stavku
        </label>
        <input id={id} className={ui.input} maxLength={200} placeholder="Dodaj svoju stavku" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit" className={ui.iconButton} aria-label="Dodaj na spisak" title="Dodaj na spisak" disabled={!name.trim()}>
          <Plus size={22} aria-hidden="true" />
        </button>
      </form>
      <div className={styles.buttons}>
        <button type="button" className="button" disabled={kept === 0} onClick={() => onAction(action("go", choice))}>
          <Play size={18} aria-hidden="true" />
          Nastavi sa {kept}
        </button>
        <button type="button" className="button secondary" disabled={kept === 0} onClick={() => onAction(action("write", choice))}>
          Napiši samo ovo
        </button>
      </div>
    </>
  );
}

/** Obaveze ulaze u plan samo kad ih korisnik ovde potvrdi. */
function Todos({ task: { id, state } }: { task: AgentTask }) {
  const { pending, run } = useAction();
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const chosen = state.todos.flatMap((_, index) => (skipped.has(index) ? [] : [index]));
  if (state.areTodosAdded) {
    return (
      <p className={styles.added}>
        <Check size={18} aria-hidden="true" />
        Obaveze su dodate u plan.
      </p>
    );
  }
  return (
    <div className={styles.todos}>
      <h4>Predlog obaveza</h4>
      <ul className={styles.checks}>
        {state.todos.map(({ title, date }, index) => (
          <li key={index}>
            <label>
              <input
                type="checkbox"
                checked={!skipped.has(index)}
                onChange={() =>
                  setSkipped((current) => {
                    const next = new Set(current);
                    if (!next.delete(index)) next.add(index);
                    return next;
                  })
                }
              />
              <span>
                <strong>{title}</strong>
                <span>{date ? date.split("-").reverse().map(Number).join(". ") + "." : "bez datuma"}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="button" disabled={pending || chosen.length === 0} onClick={() => run(() => addAgentTodos(id, chosen))}>
        Dodaj u obaveze ({chosen.length})
      </button>
    </div>
  );
}

const TITLES: Record<AgentTask["status"], string> = {
  plan: "Plan", running: "Rajka radi", review: "Pregledaj spisak", limited: "Stigla sam do granice", done: "Kako je rađeno", stopped: "Zaustavljeno", failed: "Posao je prekinut",
};

/** Posao agenta ispod pitanja: plan, tok uživo, pregled spiska i nastavak. */
export function AgentCard({ task, isRunning, onAction, cap }: Props) {
  const { state } = task;
  // Ako se server ugasio usred posla, stanje je ostalo „running“, a niko ne radi.
  const status = isRunning ? "running" : task.status === "running" ? "failed" : task.status;
  const isWaiting = onAction !== null && (status === "plan" || status === "review");
  const current = state.steps.findLast((step) => step.state === "running");
  const finished = state.steps.filter((step) => step !== current);
  const canContinue = onAction !== null && (status === "limited" || status === "stopped" || status === "failed");
  const kept = state.rows.filter(({ isDropped }) => !isDropped).length;

  if (status === "done" || (!onAction && !isRunning)) {
    return (
      <div className={styles.past}>
        {state.steps.length > 0 && (
          <details>
            <summary>
              <RajkaIcon size={18} aria-hidden="true" />
              <span>
                Rajka · koraka: {state.steps.length} · kredita: {formatCount(state.credits)}
              </span>
              <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <p>{state.goal}</p>
            {state.problem && <p className={ui.error}>{state.problem}</p>}
            <Steps steps={state.steps} />
          </details>
        )}
        {state.todos.length > 0 && <Todos task={task} />}
      </div>
    );
  }

  return (
    <section className={styles.card} aria-label="Posao koji Rajka radi">
      <header>
        <RajkaIcon size={20} aria-hidden="true" />
        <h3>{TITLES[status]}</h3>
      </header>
      {status === "plan" && isWaiting && <PlanView task={task} cap={cap} onAction={onAction} />}
      {status === "review" && isWaiting && <ReviewView task={task} onAction={onAction} />}
      {status === "running" && (
        <>
          <p className={styles.goal}>{state.goal}</p>
          <div aria-live="polite">
            {current ? <Steps steps={[current]} /> : <p className={styles.muted}>{state.steps.length > 0 ? "Biram sledeći korak…" : "Počinjem…"}</p>}
          </div>
          {state.kind === "list" && kept > 0 && <p className={styles.muted}>Na spisku za sada: {kept}</p>}
          <Credits credits={state.credits} limit={state.limit} />
        </>
      )}
      {(status === "limited" || status === "stopped" || status === "failed") && (
        <>
          <p>
            {state.problem ||
              (status === "limited"
                ? "Napisala sam šta je nađeno do sada. Mogu da nastavim odavde."
                : status === "stopped"
                  ? "Nađeno je sačuvano, pa može da se nastavi."
                  : "Veza sa serverom je prekinuta. Nađeno je sačuvano.")}
          </p>
          <Credits credits={state.credits} limit={state.limit} />
        </>
      )}
      {canContinue && (
        <div className={styles.buttons}>
          <button type="button" className="button" onClick={() => onAction(action("go"))}>
            <Play size={18} aria-hidden="true" />
            Nastavi (još do {formatCount(cap)})
          </button>
          {status !== "limited" && (kept > 0 || state.steps.length > 0) && (
            <button type="button" className="button secondary" onClick={() => onAction(action("write"))}>
              Napiši šta je nađeno
            </button>
          )}
        </div>
      )}
      {!isWaiting && finished.length > 0 && (
        <details className={styles.history}>
          <summary>
            Urađeno: {finished.length}
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <Steps steps={finished} />
        </details>
      )}
      {state.todos.length > 0 && !isRunning && <Todos task={task} />}
    </section>
  );
}
