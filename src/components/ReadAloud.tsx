"use client";

import { Pause, Play, SkipForward, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechPart } from "@/lib/speech";
import { useApp } from "./AppProvider";
import styles from "./read-aloud.module.css";
import { describeVoiceError, fetchVoice, playVoice, savedSpeed, saveSpeed, SPEEDS } from "./voice";

// Pušta se odmah na dodir, jer telefon posle toga dozvoljava i zvuk koji stigne kasnije.
const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQIAAAAAAA==";

/** Čitanje naglas. `player` je traka sa pauzom i brzinom, i mora da bude na strani. */
export function useReadAloud() {
  const { showToast } = useApp();
  const audio = useRef<HTMLAudioElement>(null);
  /** Prekida čitanje koje je u toku. */
  const running = useRef<AbortController | null>(null);
  const skip = useRef<() => void>(() => {});
  const [current, setCurrent] = useState<SpeechPart | null>(null);
  const [isPaused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);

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
        await playVoice(player, voice, player.defaultPlaybackRate || rate, signal, (next) => {
          skip.current = next;
        });
        if (signal.aborted) return;
      }
      stop();
    } catch (error) {
      if (signal.aborted) return;
      stop();
      showToast({ message: describeVoiceError(error) });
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
    saveSpeed(next);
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
