"use client";

import { useOptimistic, useRef, useState } from "react";
import { saveRajkaSettings } from "@/actions/settings";
import { describeEffort, findEffort, findModel, MODELS } from "@/lib/chat-models";
import { formatCount } from "@/lib/format";
import type { Memory } from "@/lib/memory-rules";
import { ANSWER_LENGTHS, MAX_ABOUT, MAX_RULES, startOptions, type RajkaSettings as Settings } from "@/lib/rajka-settings";
import type { SearchUsage } from "@/lib/tavily";
import { AGENT_CAPS, findWebChoice } from "@/lib/web-modes";
import { useAction, useApp } from "./AppProvider";
import { EffortSheet } from "./chat/EffortSheet";
import { ModelSheet, type ChatGptChoice } from "./chat/ModelSheet";
import { WebSheet } from "./chat/WebSheet";
import { Segmented } from "./fields";
import { MemoriesSheet } from "./RajkaMemories";
import { SettingsButton, SettingsGroup, SettingsSwitch } from "./SettingsRow";
import settingsStyles from "./settings.module.css";
import { Sheet } from "./Sheet";
import styles from "./ui.module.css";

const TEXTS = {
  about: {
    title: "Šta zna o meni",
    label: "Napiši nekoliko rečenica o sebi",
    hint: "Na primer čime se baviš, gde živiš i šta Rajka ne mora svaki put da pita.",
    empty: "Još ništa nije upisano",
    max: MAX_ABOUT,
  },
  rules: {
    title: "Moja pravila",
    label: "Kako Rajka treba da odgovara",
    hint: "Na primer: „Uvek mi daj i cenu“ ili „Mejlove piši bez uvoda“.",
    empty: "Još nijedno nije upisano",
    max: MAX_RULES,
  },
};
type TextKey = keyof typeof TEXTS;

const LENGTH_NOTES: Record<Settings["answerLength"], string> = {
  short: "Odmah odgovor, a detalji samo kad ih tražiš.",
  medium: "Odgovor, pa glavni razlozi i primer.",
  detailed: "Odgovor, pa celo objašnjenje sa koracima. Duže se piše.",
};

/** Sve se čuva čim se izabere, osim teksta, koji ima svoje dugme. */
export function RajkaSettings({ saved, memories, chatGpt, searchUsage }: { saved: Settings; memories: Memory[]; chatGpt: ChatGptChoice; searchUsage: SearchUsage | null }) {
  const { others, showToast } = useApp();
  const { run } = useAction();
  const [settings, apply] = useOptimistic(saved, (current, change: Partial<Settings>) => ({ ...current, ...change }));
  const [open, setOpen] = useState<TextKey | "memories" | "model" | "effort" | "web" | null>(null);
  const close = () => setOpen(null);
  const save = (change: Partial<Settings>, onDone?: () => void) =>
    run(() => saveRajkaSettings(change), {
      optimistic: () => apply(change),
      onSuccess: onDone,
      onError: (message) => {
        showToast({ message });
        onDone?.();
      },
    });

  const model = findModel(settings.model, [...MODELS, ...chatGpt.models]);
  const effort = findEffort(model, settings.effort);
  const { web, creditCap } = startOptions(settings);
  const isNvidia = model.provider === "nvidia";
  const everyone = others.join(", ") || "drugi nalozi";

  return (
    <>
      <SettingsGroup id="answers-title" title="Kako odgovara" note="Važi u svim chatovima.">
        <SettingsButton id="sta-zna" title={TEXTS.about.title} value={settings.about || TEXTS.about.empty} onClick={() => setOpen("about")} />
        <SettingsButton id="pravila" title={TEXTS.rules.title} value={settings.rules || TEXTS.rules.empty} onClick={() => setOpen("rules")} />
        <div id="duzina" className={settingsStyles.block}>
          <h3>Dužina odgovora</h3>
          <Segmented
            label="Dužina odgovora"
            options={[...ANSWER_LENGTHS]}
            value={settings.answerLength}
            onChange={(answerLength) => save({ answerLength })}
          />
          <p>{LENGTH_NOTES[settings.answerLength]}</p>
        </div>
      </SettingsGroup>

      <SettingsGroup
        id="memory-title"
        title="Pamćenje"
        note="Trajne stvari koje pomeneš u privatnim chatovima, i ono što je u ostalim razgovorima. Ide uz pitanja, i NVIDIA-i, koja sme da to koristi za svoje modele."
      >
        <SettingsSwitch
          id="pamcenje"
          title="Sama pamti o meni"
          value={settings.remembers ? "Ispod odgovora piše šta je zapamtila" : "Ne pamti i ne koristi zapamćeno"}
          isOn={settings.remembers}
          onChange={(remembers) => save({ remembers })}
        />
        <SettingsButton id="zapamceno" title="Rajka je zapamtila" value={memories.at(-1)?.content ?? "Još ništa"} onClick={() => setOpen("memories")} />
        <SettingsSwitch
          id="vidi-chatove"
          title="Gleda ostale kanale i chatove"
          value={settings.seesChats ? "Potraži ih kad joj zatrebaju za odgovor" : "Isključeno"}
          isOn={settings.seesChats}
          onChange={(seesChats) => save({ seesChats })}
        />
      </SettingsGroup>

      <SettingsGroup
        id="planner-title"
        title="Moje obaveze"
        note="Ono što pogleda ide NVIDIA-i, koja sme da ga koristi za svoje modele, a uz GPT modele i OpenAI-ju. Menja samo ono što tražiš, u privatnim chatovima. Trajno brisanje i više obaveza odjednom prvo potvrđuješ."
      >
        <SettingsSwitch
          id="vidi-obaveze"
          title="Vidi obaveze i navike"
          value={settings.seesPlanner ? "Pogleda ih kad joj zatrebaju za odgovor" : "Isključeno"}
          isOn={settings.seesPlanner}
          onChange={(seesPlanner) => save(seesPlanner ? { seesPlanner } : { seesPlanner, changesPlanner: false })}
        />
        <SettingsSwitch
          id="menja-obaveze"
          title="Sme da menja obaveze i navike"
          value={settings.seesPlanner && settings.changesPlanner ? "Dodaje, menja, otkazuje i briše kad joj kažeš" : "Isključeno"}
          isOn={settings.seesPlanner && settings.changesPlanner}
          onChange={(changesPlanner) => save(changesPlanner ? { seesPlanner: true, changesPlanner } : { changesPlanner })}
        />
      </SettingsGroup>

      <SettingsGroup id="start-title" title="Novi chat počinje sa" note="U samom chatu i dalje sve možeš da promeniš.">
        <SettingsButton id="novi-model" title="Model" value={model.name} onClick={() => setOpen("model")} />
        {effort ? (
          <SettingsButton id="novi-razmisljanje" title="Razmišljanje" value={describeEffort(effort).name} onClick={() => setOpen("effort")} />
        ) : (
          <SettingsSwitch id="novi-razmisljanje" title="Razmišljanje" value="Sporije, ali tačnije" isOn={settings.think} onChange={(think) => save({ think })} />
        )}
        {isNvidia ? (
          <SettingsButton id="novi-internet" title="Internet" value={findWebChoice(web).name} onClick={() => setOpen("web")} />
        ) : (
          <SettingsSwitch id="novi-internet" title="Internet" value="Traži kad joj zatreba" isOn={web !== "off"} onChange={(isOn) => save({ web: isOn ? "search" : "off" })} />
        )}
        <SettingsSwitch id="novi-grafikoni" title="Grafikoni i dijagrami" value="Troše više tokena uz svako pitanje" isOn={settings.visuals} onChange={(visuals) => save({ visuals })} />
        <SettingsSwitch id="novi-pomoc" title="Upravljanje aplikacijom" value="Zna gde je šta i otvara; troši više tokena" isOn={settings.guide} onChange={(guide) => save({ guide })} />
        <SettingsSwitch
          id="novi-privatnost"
          title="Privatan chat"
          value={settings.isPrivate ? "Vidiš ga samo ti" : `Vide ga i ${everyone}`}
          isOn={settings.isPrivate}
          onChange={(isPrivate) => save({ isPrivate })}
        />
      </SettingsGroup>

      <SettingsGroup id="task-title" title="Rajka istražuje" note="Opcija u meniju globusa, za veći posao. Radi uz Nemotron i Qwen.">
        <TaskCredits value={settings.taskCredits} onSave={(taskCredits, onDone) => save({ taskCredits }, onDone)} />
        <SettingsSwitch
          id="istrazivanje-plan"
          title="Prvo mi pokaži plan"
          value={settings.showPlan ? "Kreće tek kad dodirneš „Kreni“" : "Kreće odmah, bez pitanja"}
          isOn={settings.showPlan}
          onChange={(showPlan) => save({ showPlan })}
        />
      </SettingsGroup>

      {(open === "about" || open === "rules") && <TextSheet name={open} saved={settings[open]} onClose={close} />}
      {open === "memories" && <MemoriesSheet memories={memories} onClose={close} />}
      {open === "model" && <ModelSheet current={model} chatGpt={chatGpt} onChoose={({ id }) => save({ model: id, effort: null })} onClose={close} />}
      {open === "effort" && effort && <EffortSheet model={model} current={effort} onChoose={(next) => save({ effort: next })} onClose={close} />}
      {open === "web" && (
        <WebSheet
          web={web}
          creditCap={creditCap}
          settings={settings}
          usage={searchUsage}
          onChoose={(next) =>
            // Kad istražuje ima svoju granicu, istu kao na klizaču ispod.
            save(next.web === "agent" ? { web: next.web, taskCredits: next.creditCap } : next)
          }
          onClose={close}
        />
      )}
    </>
  );
}

/** Koliko se čeka posle poslednjeg pomeraja klizača, da se ne čuva svaki podeok. */
const SAVE_DELAY = 500;

function TaskCredits({ value, onSave }: { value: number; onSave: (credits: number, onDone: () => void) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const shown = draft ?? value;
  return (
    <div id="istrazivanje-krediti" className={settingsStyles.block}>
      <label htmlFor="task-credits">
        Najviše kredita po istraživanju
        <strong>{formatCount(shown)}</strong>
      </label>
      <input
        id="task-credits"
        type="range"
        min={0}
        max={AGENT_CAPS.length - 1}
        value={AGENT_CAPS.indexOf(shown)}
        aria-valuetext={`${shown}`}
        aria-describedby="task-credits-note"
        onChange={(event) => {
          const next = AGENT_CAPS[Number(event.target.value)];
          setDraft(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => onSave(next, () => setDraft((current) => (current === next ? null : current))), SAVE_DELAY);
        }}
      />
      <p id="task-credits-note">Kad stigne do granice, napiše šta je našla, a ti biraš da li nastavlja.</p>
    </div>
  );
}

function TextSheet({ name, saved, onClose }: { name: TextKey; saved: string; onClose: () => void }) {
  const { showToast } = useApp();
  const { pending, run } = useAction();
  const [text, setText] = useState(saved);
  const [error, setError] = useState("");
  const { title, label, hint, max } = TEXTS[name];
  const isDirty = text.trim() !== saved;
  return (
    <Sheet title={title} isDirty={isDirty} onClose={onClose}>
      <form
        noValidate
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          run(() => saveRajkaSettings({ [name]: text }), {
            onError: setError,
            onSuccess: () => {
              onClose();
              showToast({ message: `Sačuvano: ${title}` });
            },
          });
        }}
      >
        <div className={styles.field}>
          <label htmlFor="rajka-text">{label}</label>
          <p id="rajka-text-hint" className={settingsStyles.hint}>
            {hint}
          </p>
          <textarea
            id="rajka-text"
            className={styles.input}
            rows={7}
            maxLength={max}
            aria-describedby="rajka-text-hint rajka-text-warning rajka-text-error"
            aria-invalid={error ? true : undefined}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <p className={settingsStyles.count}>
            {formatCount(text.length)} / {formatCount(max)}
          </p>
        </div>
        <p id="rajka-text-warning" className={settingsStyles.warning}>
          Ovo ide uz svako tvoje pitanje, i NVIDIA-i, koja sme da ga koristi za svoje modele. Ne upisuj lozinke ni podatke klijenata.
        </p>
        <div className={styles.saveBar}>
          <p id="rajka-text-error" role="alert" className={styles.error}>
            {error}
          </p>
          <button type="submit" className="button" disabled={pending || !isDirty}>
            {pending ? "Čuvam…" : "Sačuvaj"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
