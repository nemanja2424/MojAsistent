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

async function fetchVoice(text: string, signal: AbortSignal): Promise<Blob | null> {
  const response = await fetch("/api/glas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    signal,
  });
  if (response.status === 204) return null;
  if (response.status === 429) throw new Error(await response.text());
  if (!response.ok) throw new Error(response.status === 503 ? "Glas nije spreman na serveru." : "Čitanje nije uspelo.");
  return response.blob();
}

const savedSpeed = () => {
  const saved = Number(localStorage.getItem(SPEED_KEY));
  return SPEEDS.includes(saved) ? saved : DEFAULT_SPEED;
};

/** Dugme koje čita ekran naglas, i traka dok čitanje traje. */
export function ReadAloud({ parts }: { parts: SpeechPart[] }) {
  const { showToast } = useApp();
  const audio = useRef<HTMLAudioElement>(null);
  /** Prekida čitanje koje je u toku. */
  const running = useRef<AbortController | null>(null);
  const skip = useRef<() => void>(() => {});
  /** Najnoviji sadržaj ekrana: ono što je u međuvremenu završeno više se ne čita. */
  const latest = useRef(parts);
  const [current, setCurrent] = useState<SpeechPart | null>(null);
  const [isPaused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);

  useEffect(() => {
    latest.current = parts;
  }, [parts]);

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

  const start = async () => {
    const player = audio.current;
    if (!player) return;
    stop();
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    const rate = savedSpeed();
    setSpeed(rate);
    player.src = SILENCE;
    player.play().catch(() => {});

    const queue = parts;
    setCurrent(queue[0]);
    const load = (index: number) => {
      const voice = index < queue.length ? fetchVoice(queue[index].text, signal) : Promise.resolve(null);
      voice.catch(() => {}); // greška se obrađuje kad deo dođe na red
      return voice;
    };
    try {
      let next = load(0);
      for (const [index, part] of queue.entries()) {
        const voice = await next;
        if (signal.aborted) return;
        next = load(index + 1); // sledeći deo se sprema dok se ovaj čita
        const isGone = part.target && !latest.current.some((other) => other.target === part.target);
        if (!voice || isGone) continue;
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

  return (
    <>
      <button
        type="button"
        className={styles.start}
        aria-label={current ? "Zaustavi čitanje" : "Pročitaj naglas"}
        title={current ? "Zaustavi čitanje" : "Pročitaj naglas šta je danas"}
        aria-pressed={current !== null}
        onClick={current ? stop : start}
      >
        <Volume2 size={24} aria-hidden="true" />
      </button>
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
}
