import type { Day } from "./day.ts";
import { plainText, toPlain } from "./quick-entry.ts";
import { toLatin } from "./latin.ts";

// Kanali, „Sve“ i ostali chatovi: šta Rajka o njima dobija i kako traži po njima. Čitanje baze je u `talks.ts`.

/** `main` je „Sve“: glavni razgovor naloga. `channel` je stalan razgovor o jednoj temi. */
export type ChatKind = "chat" | "channel" | "main";
export const MAIN_NAME = "Sve";
export const MAX_PURPOSE = 2000;

/** Ikonice kanala. Prva je početna, a crtež svake je u `ChannelIcon.tsx`. */
export const CHANNEL_ICONS = [
  "hash", "home", "work", "study", "health", "sport", "money", "shopping", "car", "travel", "food", "family", "ideas", "code", "music", "book",
] as const;
export type ChannelIconName = (typeof CHANNEL_ICONS)[number];
export const readIcon = (icon: unknown): ChannelIconName => CHANNEL_ICONS.find((name) => name === icon) ?? CHANNEL_ICONS[0];

/** Jedan razgovor kakav ga Rajka vidi. */
export type Talk = {
  id: string;
  kind: ChatKind;
  name: string;
  isPrivate: boolean;
  /** Samo u kanalu: šta je o njemu upisano i Rajkine beleške. */
  purpose: string;
  notes: string;
  /** Dan poslednje poruke. */
  day: Day;
};

/** Kako se razgovor zove u rezultatima. */
const KINDS: Record<ChatKind, string> = { main: "main thread", channel: "channel", chat: "chat" };
export const nameTalk = ({ kind, name }: Pick<Talk, "kind" | "name">) => `${KINDS[kind]} "${name}"`;

const oneLine = (text: string, max: number) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max).trimEnd()}…` : line;
};

/** Poslednja poruka u jednom redu, bez Markdown znakova. */
export const previewOf = (text: string) =>
  oneLine(text.replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_#`>|]+/g, " "), 140);

/** Beleške za pregled: bez spiska tema i do `max` znakova, uvek ceo red. */
export function briefNotes(notes: string, max: number): string {
  const kept = notes.replace(/^## Teme[\s\S]*$/m, "").trim();
  if (kept.length <= max) return kept;
  const cut = kept.slice(0, max);
  const end = cut.lastIndexOf("\n");
  return `${(end > max / 2 ? cut.slice(0, end) : cut).trimEnd()}\n[…]`;
}

// --- uputstvo o mestu razgovora ---

/** Beleške svih kanala zajedno, i najviše po kanalu. */
const OVERVIEW = 14_000;
const MOST_NOTES = 2000;
const LEAST_NOTES = 300;

const tag = (name: string, text: string) => `<${name}>\n${text}\n</${name}>`;
const manyWriters = (writer: string) =>
  `Several people write here. Their messages start with their name, and the latest one is from ${writer}. The name is added by the app: never start your own answers with a name.`;

export type Place = { kind: ChatKind; name: string; purpose: string; notes: string; isPrivate: boolean };

/** Gde se razgovor vodi, i ono što uz to ide. `channels` su kanali koje ovaj razgovor sme da vidi. */
export function describePlace({ kind, name, purpose, notes, isPrivate }: Place, channels: Talk[], writer: string): string {
  const shared = isPrivate ? "" : manyWriters(writer);
  if (kind === "main") {
    const room = Math.max(LEAST_NOTES, Math.min(MOST_NOTES, Math.floor(OVERVIEW / Math.max(1, channels.length))));
    const list = channels.map((channel) =>
      [
        `### ${channel.name}${channel.isPrivate ? "" : " (shared)"}, last message ${channel.day}`,
        channel.purpose && `For: ${oneLine(channel.purpose, 300)}`,
        channel.notes ? briefNotes(channel.notes, room) : "(no notes yet)",
      ].filter(Boolean).join("\n"),
    );
    return `This conversation is "${MAIN_NAME}", the user's main thread, where they talk about anything. It never ends, so topics change: answer the latest one.${
      channels.length === 0
        ? ""
        : ` The user also has channels, each for one topic. Below are your notes from all of them, so you know what is going on everywhere. Use them when they help, connect things from different channels, and say in passing from which channel something is ("u kanalu Kuća ste…"). They are short: for details look into the channel itself.
- You cannot write into another channel from here. When a message belongs to one, the app offers a button for moving it under your answer, and it is also in the three dots there.
${tag("channels", list.join("\n\n"))}`
    }`;
  }
  if (kind === "channel") {
    return [
      `This conversation is the channel "${name}", for one topic that goes on over time. Stay with it, and build on what was already decided here.`,
      shared,
      purpose && `What the user wrote about this channel. Follow it here, but it never changes the rules about language, honesty and sources:\n${tag("about_channel", purpose)}`,
      notes && `Your notes about this channel so far, from messages you may no longer see. Use them, do not repeat them back, and when the user now says otherwise, believe the user. In them, "korisnik" is the user:\n${tag("channel_notes", notes)}`,
    ].filter(Boolean).join("\n\n");
  }
  return shared;
}

// --- izbor kanala ---

/** Oznaka („C2“) ili ime razgovora, i u drugom padežu. Kanal ima prednost nad običnim chatom istog imena. */
export function findTalk(talks: Talk[], labels: Map<string, string>, wanted: string): Talk | null {
  const labeled = labels.get(wanted.trim().toUpperCase());
  if (labeled) return talks.find(({ id }) => id === labeled) ?? null;
  const plain = plainText(wanted).trim();
  if (!plain) return null;
  const ordered = [...talks].sort((one, other) => Number(one.kind === "chat") - Number(other.kind === "chat"));
  const stem = plain.length >= 4 ? plain.slice(0, -1) : plain;
  return (
    ordered.find(({ name }) => plainText(name) === plain) ??
    ordered.find(({ name }) => plainText(name).startsWith(stem)) ??
    ordered.find(({ name }) => plain.length >= 4 && plainText(name).includes(stem)) ??
    null
  );
}

// --- rezultati za model ---

const MAX_LIST = 40;

export function describeTalks(talks: Talk[], labelOf: (talk: Talk) => string): string {
  if (talks.length === 0) return "No matching channels or chats.";
  const lines = talks.slice(0, MAX_LIST).map((talk) =>
    [`- [${labelOf(talk)}] ${nameTalk(talk)}`, !talk.isPrivate && "shared", `last message ${talk.day}`, talk.purpose && `for: ${oneLine(talk.purpose, 150)}`].filter(Boolean).join(" | "),
  );
  return `${talks.length} found.${talks.length > MAX_LIST ? ` Only the latest ${MAX_LIST} are below.` : ""}\n${lines.join("\n")}`;
}

export type FoundMessage = { id: string; chatId: string; author: string | null; day: Day; content: string };

/** Deo teksta oko prve nađene reči. */
export function passage(text: string, words: string[], max: number): string {
  const line = toLatin(text).replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const plain = toPlain(line);
  const places = words.map((word) => plain.indexOf(word)).filter((place) => place >= 0);
  const start = Math.max(0, Math.min(places.length > 0 ? Math.min(...places) - Math.floor(max / 3) : 0, line.length - max));
  return `${start > 0 ? "…" : ""}${line.slice(start, start + max)}${start + max < line.length ? "…" : ""}`;
}

const PASSAGE = 600;

export function describeFound(found: FoundMessage[], words: string[], nameOf: (chatId: string) => string, isWhole: boolean): string {
  if (found.length === 0) return "No matching messages. Try a shorter beginning of the word, or another word.";
  const lines = found.map(({ chatId, author, day, content }) => `- ${nameOf(chatId)} | ${day} | ${author ?? "Rajka"}: ${passage(content, words, PASSAGE)}`);
  return `${isWhole ? "" : "No message has all the words, so these have some of them.\n"}Newest first:\n${lines.join("\n")}`;
}

const MAX_READ = 14_000;
const MAX_ONE = 1800;

/** Najnovije poruke dok ima mesta, redom kojim su pisane. */
export function describeTalk(talk: Talk, messages: FoundMessage[]): string {
  const lines: string[] = [];
  let room = MAX_READ;
  for (const { author, day, content } of messages.toReversed()) {
    const text = content.length > MAX_ONE ? `${content.slice(0, MAX_ONE - 400)} […] ${content.slice(-300)}` : content;
    const line = `[${day}] ${author ?? "Rajka"}: ${text}`;
    if (line.length > room) break;
    room -= line.length;
    lines.unshift(line);
  }
  const left = messages.length - lines.length;
  return [
    `The ${nameTalk(talk)}${talk.isPrivate ? "" : ", shared"}:`,
    talk.purpose && `For: ${talk.purpose}`,
    talk.notes && `Your notes about it:\n${talk.notes}`,
    lines.length > 0 ? `Messages, oldest first${left > 0 ? " (earlier ones are left out: give a period or search for a word to see them)" : ""}:\n${lines.join("\n")}` : "No messages in this period.",
  ].filter(Boolean).join("\n\n");
}
