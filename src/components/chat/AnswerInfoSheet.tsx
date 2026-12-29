"use client";

import { formatDuration, type AnswerInfo, type PlannerLog } from "@/lib/answer-info";
import { describeEffort, MAIN_MODEL } from "@/lib/chat-models";
import { formatCount } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";
import { withoutVisuals } from "@/lib/visuals";
import { findWebChoice } from "@/lib/web-modes";
import { Sheet } from "../Sheet";
import styles from "./chat.module.css";

type Row = [name: string, value: string | number | null];

/** Red bez vrednosti se ne prikazuje. */
function Group({ title, rows, children }: { title: string; rows: Row[]; children?: React.ReactNode }) {
  return (
    <section className={styles.infoGroup}>
      <h3>{title}</h3>
      <dl>
        {rows.map(
          ([name, value]) =>
            value !== null && (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{typeof value === "number" ? formatCount(value) : value}</dd>
              </div>
            ),
        )}
      </dl>
      {children}
    </section>
  );
}

/** Svaki pogled u obaveze: šta je model popunio, kako je to shvaćeno i koliko je nađeno. */
function PlannerCalls({ planner, model }: { planner: PlannerLog | null; model: string }) {
  if (!planner) return <Group title="Obaveze i chatovi" rows={[["Pristup", "Nije bio uključen"]]} />;
  const { isShared, isDirect, isBroken, calls } = planner;
  const isSplit = ({ asked }: PlannerLog["calls"][number]) => asked.startsWith("delegate(");
  const splits = calls.filter(isSplit);
  const changes = calls.filter((call) => call.result !== undefined && !isSplit(call)).length;
  const looks = calls.length - changes - splits.length;
  return (
    <Group
      title="Obaveze i chatovi"
      rows={[
        ["Pristup", isShared ? "Samo zajedničko" : "Sve tvoje i zajedničko"],
        ["Šta se traži bira", isDirect ? model : model.startsWith("GPT") ? `${model}, pre odgovora` : `${MAIN_MODEL.label}, pre odgovora`],
        ["Traženo", looks > 0 ? looks : isBroken ? "Izbor nije uspeo" : "Nije bilo potrebno"],
        ["Izmene", changes || null],
        ["Zadato u pozadini", splits.at(-1)?.result || null],
      ]}
    >
      {calls.length > 0 && (
        <ol className={styles.plannerCalls}>
          {calls.map(({ round, asked, name, ignored, found, problem, ms, result }, index) => (
            <li key={index}>
              <strong>{name || "Neispravan zahtev"}</strong>
              <code>{asked}</code>
              {ignored.length > 0 && <span>Izostavljeno, jer nije u pitanju: {ignored.join(", ")}</span>}
              <span>
                {problem || result || (found === null ? "Pročitano" : `Nađeno: ${formatCount(found)}`)} · krug {round} · {ms} ms
              </span>
            </li>
          ))}
        </ol>
      )}
    </Group>
  );
}

function Usage({ info, sources }: { info: AnswerInfo; sources: number }) {
  const isGpt = info.provider === "chatgpt";
  const thinking = info.effort ? describeEffort(info.effort).name : info.think ? "Uključeno" : "Isključeno";
  const web = info.web === "off" ? "Isključen" : isGpt ? "Pretraga preko OpenAI-ja" : findWebChoice(info.web).name;
  return (
    <>
      <Group
        title="Podešavanja"
        rows={[
          ["Model", info.model],
          ["Razmišljanje", thinking],
          ["Grafikoni i dijagrami", info.visuals ? "Uključeni" : "Isključeni"],
          ["Upravljanje aplikacijom", info.guide ? "Uključeno" : null],
          ["Internet", web],
        ]}
      />
      {info.input + info.output > 0 ? (
        <Group
          title="Tokeni"
          rows={[
            ["Ukupno", info.input + info.output],
            ["Poslato modelu", info.input],
            ["Od toga već zapamćeno", info.cached || null],
            ["Napisao model", info.output],
            ["Od toga razmišljanje", info.reasoning || null],
            ["Poziva modela", info.calls],
          ]}
        >
          <p className={styles.hint}>
            Poslato su uputstva, razgovor, prilozi, nađene strane, obaveze i delovi drugih chatova. Ime chata i sažimanje razgovora se ovde ne broje.
          </p>
        </Group>
      ) : (
        <Group title="Tokeni" rows={[]}>
          <p className={styles.hint}>Potrošnja nije poznata, jer servis nije stigao da je javi.</p>
        </Group>
      )}
      {info.planner !== undefined && <PlannerCalls planner={info.planner} model={info.model} />}
      {info.web !== "off" && (
        <Group
          title="Internet"
          rows={[
            ["Korišćen", info.lookups.length > 0 ? "Da" : "Nije bio potreban"],
            ["Tavily krediti", isGpt ? null : info.credits],
            ["Tavily ključ", info.keys?.join(", ") || null],
            ["Navedeni izvori", sources],
          ]}
        >
          {info.lookups.length > 0 && (
            <>
              <h4>Traženo i otvoreno</h4>
              <ul>
                {info.lookups.map((lookup) => (
                  <li key={lookup}>{lookup}</li>
                ))}
              </ul>
            </>
          )}
        </Group>
      )}
      <Group
        title="Brzina"
        rows={[
          ["Do prve reči", info.firstWordMs === null ? null : formatDuration(info.firstWordMs)],
          ["Ukupno", formatDuration(info.totalMs)],
        ]}
      />
    </>
  );
}

/** Kako je odgovor nastao: samo ono što je aplikacija zabeležila. */
export function AnswerInfoSheet({ message, onClose }: { message: ChatMessage; onClose: () => void }) {
  const { content, info, sources, isPartial, createdAt } = message;
  const text = withoutVisuals(content).trim();
  return (
    <Sheet title="Info o odgovoru" isDirty={false} onClose={onClose}>
      {info ? (
        <Usage info={info} sources={sources.length} />
      ) : (
        <p className={styles.hint}>Ovaj odgovor je stariji, pa model i potrošnja nisu sačuvani.</p>
      )}
      <Group
        title="Odgovor"
        rows={[
          ["Završen", new Date(createdAt).toLocaleString("sr-Latn-RS", { dateStyle: "medium", timeStyle: "short" })],
          ["Stanje", isPartial ? "Prekinut pre kraja" : "Ceo"],
          ["Reči", text ? text.split(/\s+/).length : 0],
          ["Znakova", text.length],
        ]}
      />
    </Sheet>
  );
}
