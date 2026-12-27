import type { Day } from "./day.ts";
import { addDays } from "./day.ts";
import type { Chat } from "./types.ts";

export type Language = "sr" | "en";

// Samo reči koje postoje u jednom od ova dva jezika; „do“, „on“, „to“ i slične se izostavljaju.
const ENGLISH = new Set(
  ("the is are was were am be been what how why when where who which can could should would will did does don't " +
    "i'm it's and or but of in for with from my your you we they he she this that these those have has had not " +
    "please write explain help give make tell want need about hello hi thanks yes").split(" "),
);
const SERBIAN = new Set(
  ("je su sam si smo ste da ne li se sa za od na u iz kod ali ili jer kako sta šta zasto zašto kad kada gde ko koji " +
    "koja koje koliko mi ti mu nam moj moja moje tvoj ovo ovaj ova taj imam ima treba mogu moze može hocu hoću zelim želim " +
    "napisi napiši objasni pomozi daj reci molim hvala zdravo cao ćao bi bih nije nisam jos još samo ako").split(" "),
);

/** Jezik poruke, ili null ako se iz nje ne vidi, npr. „ok“. Srpski može biti i bez kvačica. */
export function detectLanguage(text: string): Language | null {
  // Kod i adrese su uglavnom na engleskom, a ne govore ništa o jeziku pitanja.
  const plain = text.toLowerCase().replace(/```[\s\S]*?(?:```|$)|`[^`]*`|https?:\/\/\S+/g, " ").replaceAll("’", "'");
  const words = plain.match(/[\p{L}']+/gu) ?? [];
  const count = (list: Set<string>) => words.filter((word) => list.has(word)).length;
  const serbian = count(SERBIAN) + words.filter((word) => /[čćšžđ\u0400-\u04ff]/.test(word)).length;
  const english = count(ENGLISH);
  if (serbian === english) return null;
  return serbian > english ? "sr" : "en";
}

const MAX_TITLE = 60;

/** Naslov iz odgovora modela, ili null dok tema nije jasna. */
export function cleanTitle(answer: string): string | null {
  const line = answer.split("\n").find((part) => part.trim()) ?? "";
  const title = line
    .replace(/^\s*(?:naslov|ime|title)\s*:/i, "")
    .replace(/[*_#`"„“”«»]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,;:!]+$/, "");
  if (!/\p{L}/u.test(title)) return null;
  const capital = title[0].toUpperCase() + title.slice(1);
  return capital.length > MAX_TITLE ? `${capital.slice(0, MAX_TITLE - 1).trimEnd()}…` : capital;
}

/** Ime u listi i na vrhu strane. Dok nema pravog imena, to je početak prvog pitanja. */
export const chatName = ({ title, excerpt }: Pick<Chat, "title" | "excerpt">) =>
  title || excerpt.replace(/\s+/g, " ").trim() || "Novi chat";

/** Obični chatovi, bez kanala i „Sve“. Zakačeni prvi, a ostali po danu poslednje poruke. Prazne grupe se izostavljaju. */
export function groupChats(chats: Chat[], today: Day): { title: string; chats: Chat[] }[] {
  const groups = [
    { title: "Zakačeno", chats: [] as Chat[] },
    { title: "Danas", chats: [] as Chat[] },
    { title: "Juče", chats: [] as Chat[] },
    { title: "Prethodnih 7 dana", chats: [] as Chat[] },
    { title: "Prethodnih 30 dana", chats: [] as Chat[] },
    { title: "Ranije", chats: [] as Chat[] },
  ];
  const starts = [today, addDays(today, -1), addDays(today, -7), addDays(today, -30)];
  for (const chat of chats) {
    const index = starts.findIndex((start) => chat.day >= start);
    groups[chat.isPinned ? 0 : index === -1 ? groups.length - 1 : index + 1].chats.push(chat);
  }
  return groups.filter((group) => group.chats.length > 0);
}
