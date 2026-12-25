"use client";

import { Pause, Play, SkipForward, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechPart } from "@/lib/speech";
import { useApp } from "./AppProvider";
import styles from "./read-aloud.module.css";

const SPEEDS = [0.85, 1, 1.2, 1.4];
const DEFAULT_SPEED = 1.2;
const SPEED_KEY = "brzina-citanja";
// Pušta se odmah na dodir, jer telefon posle toga dozvoljava i zvuk koji stigne kasnije.
const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQIAAAAAAA==";

// Ponovno slušanje istog teksta ne troši znakove dok je strana otvorena.
const heard = new Map<string, Blob>();
const MAX_HEARD = 100;

async function fetchVoice({ text, isEnglish }: SpeechPart, signal: AbortSignal): Promise<Blob | null> {
  const known = heard.get(text);
  if (known) return known;
  const response = await fetch("/api/glas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, isEnglish }),
    signal,
  });
  if (response.status === 204) return null;
  if (response.status === 429) throw new Error(await response.text());
  if (!response.ok) throw new Error(response.status === 503 ? "Glas nije spreman na serveru." : "Čitanje nije uspelo.");
  const voice = await response.blob();
  if (heard.size >= MAX_HEARD) heard.delete(heard.keys().next().value!);
  heard.set(text, voice);
  return voice;
}

const savedSpeed = () => {
  const saved = Number(localStorage.getItem(SPEED_KEY));
  return SPEEDS.includes(saved) ? saved : DEFAULT_SPEED;
};

/** Čitanje naglas. `player` je traka sa pauzom i brzinom, i mora da bude na strani. */
export function useReadAloud() {
  const { showToast } = useApp();
  const audio = useRef<HTMLAudioElement>(null);
  /** Prekida čitanje koje je u toku. */
  const running = useRef<AbortController | null>(null);
  const skip = useRef<() => void>(() => {});
  const [current, setCurrent] = useState<SpeechPart | null>(null);
  const [isPaused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);

  const stop = useCallback(() => {
    running.current?.abort();
    running.current = null;
    audio.current?.pause();
    setCurrent(null);
    setPaused(false);
  }, []);

  useEffect(() => () => running.current?.abort(), []);

  // Red koji se čita je istaknut i vidljiv.
  const target = current?.target;
  useEffect(() => {
    const row = target ? document.getElementById(target) : null;
    if (!row) return;
    row.dataset.reading = "";
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollIntoView({ block: "center", behavior: isCalm ? "auto" : "smooth" });
    return () => {
      delete row.dataset.reading;
    };
  }, [target]);

  /** Pušta jedan deo i čeka da se završi, preskoči ili prekine. */
  const play = (player: HTMLAudioElement, voice: Blob, rate: number, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      const url = URL.createObjectURL(voice);
      const finish = (error?: Error) => {
        URL.revokeObjectURL(url);
        player.onended = null;
        player.onerror = null;
        signal.removeEventListener("abort", onAbort);
        skip.current = () => {};
        if (error) reject(error);
        else resolve();
      };
      const onAbort = () => finish();
      signal.addEventListener("abort", onAbort);
      player.onended = () => finish();
      player.onerror = () => finish(new Error("Zvuk ne može da se pusti."));
      skip.current = () => {
        player.pause();
        finish();
      };
      player.src = url;
      player.defaultPlaybackRate = rate;
      player.playbackRate = rate;
      player.play().catch((error: Error) => {
        // AbortError je samo znak da je u međuvremenu pritisnuta pauza ili stop.
        if (error.name !== "AbortError") finish(new Error("Telefon nije dozvolio zvuk. Pokušaj ponovo."));
      });
    });

  /** Poziva se odmah na dodir. `isGone` preskače ono što u međuvremenu više ne treba čitati. */
  const start = async (queue: SpeechPart[], isGone: (part: SpeechPart) => boolean = () => false) => {
    const player = audio.current;
    if (!player || queue.length === 0) return;
    stop();
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    const rate = savedSpeed();
    setSpeed(rate);
    player.src = SILENCE;
    player.play().catch(() => {});

    setCurrent(queue[0]);
    const load = (index: number) => {
      const voice = index < queue.length ? fetchVoice(queue[index], signal) : Promise.resolve(null);
      voice.catch(() => {}); // greška se obrađuje kad deo dođe na red
      return voice;
    };
    try {
      let next = load(0);
      for (const [index, part] of queue.entries()) {
        const voice = await next;
        if (signal.aborted) return;
        next = load(index + 1); // sledeći deo se sprema dok se ovaj čita
        if (!voice || isGone(part)) continue;
        setCurrent(part);
        setPaused(false);
        await play(player, voice, player.defaultPlaybackRate || rate, signal);
        if (signal.aborted) return;
      }
      stop();
    } catch (error) {
      if (signal.aborted) return;
      stop();
      const isOffline = error instanceof TypeError;
      showToast({ message: isOffline || !(error instanceof Error) ? "Nema veze sa serverom." : error.message });
    }
  };

  const togglePause = () => {
    const player = audio.current;
    if (!player) return;
    if (isPaused) player.play().catch(() => {});
    else player.pause();
    setPaused(!isPaused);
  };

  const changeSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    localStorage.setItem(SPEED_KEY, String(next));
    setSpeed(next);
    if (!audio.current) return;
    audio.current.defaultPlaybackRate = next;
    audio.current.playbackRate = next;
  };

  const player = (
    <>
      <audio ref={audio} hidden />
      {current && (
        <div className={styles.bar} role="group" aria-label="Čitanje naglas" data-reading-bar>
          <p>{current.text}</p>
          <button type="button" aria-label={isPaused ? "Nastavi" : "Pauza"} title={isPaused ? "Nastavi" : "Pauza"} onClick={togglePause}>
            {isPaused ? <Play size={22} aria-hidden="true" /> : <Pause size={22} aria-hidden="true" />}
          </button>
          <button type="button" aria-label="Sledeće" title="Preskoči na sledeće" onClick={() => skip.current()}>
            <SkipForward size={22} aria-hidden="true" />
          </button>
          <button type="button" aria-label={`Brzina ${speed}`} title="Promeni brzinu" onClick={changeSpeed}>
            {String(speed).replace(".", ",")}×
          </button>
          <button type="button" aria-label="Zaustavi" title="Zaustavi čitanje" onClick={stop}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
  return { isReading: current !== null, start, stop, player };
}

/** Dugme koje čita ekran Danas. */
export function ReadAloud({ parts }: { parts: SpeechPart[] }) {
  const { isReading, start, stop, player } = useReadAloud();
  /** Najnoviji sadržaj ekrana: ono što je u međuvremenu završeno više se ne čita. */
  const latest = useRef(parts);
  useEffect(() => {
    latest.current = parts;
  }, [parts]);
  const isGone = ({ target }: SpeechPart) => target !== undefined && !latest.current.some((other) => other.target === target);

  return (
    <>
      <button
        type="button"
        className={styles.start}
        aria-label={isReading ? "Zaustavi čitanje" : "Pročitaj naglas"}
        title={isReading ? "Zaustavi čitanje" : "Pročitaj naglas šta je danas"}
        aria-pressed={isReading}
        onClick={isReading ? stop : () => start(parts, isGone)}
      >
        <Volume2 size={24} aria-hidden="true" />
      </button>
      {player}
    </>
  );
}
