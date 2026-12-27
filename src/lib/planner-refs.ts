import type { Day } from "./day.ts";
import { toLatin } from "./latin.ts";
import { toPlain } from "./quick-entry.ts";
import type { ItemStatus } from "./types";

// Nazivi obaveza i navika u Rajkinom odgovoru koji mogu da se dodirnu. Model o tome ne zna ništa: aplikacija
// pamti šta mu je dala, pa te nazive traži u onome što je napisao.

/** Obaveza, navika, samostalan podsetnik ili chat koji je Rajka dobila. `name` je naziv kakav je tada bio. */
export type PlannerRef = { kind: "task" | "habit" | "reminder" | "chat"; id: string; name: string; /** Poruka nađena u chatu. */ messageId?: string };

/** Ista, kako stoji sada. Status ima samo obaveza, a dan i podsetnik. */
export type ShownRef = PlannerRef & { title: string; day: Day | null; status: ItemStatus | null };

/** Sve što ima isti naziv. */
export type RefGroup = { keys: string[]; refs: ShownRef[] };

/** Mala slova bez kvačica i novih redova. Dužina ostaje ista, da se nađeno mesto iseče iz originala. */
const fold = (text: string) => toPlain(text.replace(/\s/g, " "));
const oneLine = (name: string) => name.replace(/\s+/g, " ").trim();

const MIN_NAME = 3;

export function groupRefs(refs: ShownRef[]): RefGroup[] {
  const groups = new Map<string, RefGroup>();
  for (const ref of refs) {
    // Imena kanala su obične reči, kao „Sve“ i „Kuća“, pa se u tekstu ne označavaju.
    if (ref.kind === "chat") continue;
    const name = oneLine(ref.name);
    // Naziv upisan ćirilicom Rajka piše latinicom.
    const keys = [...new Set([fold(toLatin(name)), fold(name)])];
    if (keys[0].length < MIN_NAME) continue;
    const group = groups.get(keys[0]) ?? { keys, refs: [] };
    if (!group.refs.some(({ kind, id }) => kind === ref.kind && id === ref.id)) group.refs.push(ref);
    groups.set(keys[0], group);
  }
  // Duži naziv ima prednost, da „Ponuda“ ne preseče „Ponuda za Marka“.
  return [...groups.values()].sort((one, other) => other.keys[0].length - one.keys[0].length);
}

/** Bez grupa je običan tekst. Više njih je kad naziv podjednako liči na nekoliko obaveza, pa se bira. */
export type RefPiece = { text: string; groups: RefGroup[] };
const MAX_CHOICES = 4;

const isLetter = (character: string | undefined) => character !== undefined && /[\p{L}\p{N}]/u.test(character);

/** Mesto cele reči ili izraza koje još nije zauzeto, ili -1. */
function findName(plain: string, key: string, isTaken: (start: number, end: number) => boolean): number {
  for (let start = plain.indexOf(key); start >= 0; start = plain.indexOf(key, start + 1)) {
    const end = start + key.length;
    if (!isLetter(plain[start - 1]) && !isLetter(plain[end]) && !isTaken(start, end)) return start;
  }
  return -1;
}

// --- sličan naziv ---

/** Reči koje same ne znače nijednu određenu obavezu, kao „9 obaveza“. */
export const GENERAL_WORDS = /^(obavez|zadat|zadac|navik|task|danas|sutra)/;

const wordsOf = (plain: string) => plain.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2);

/** Koliko slova treba dodati, obrisati ili zameniti. */
function distance(one: string, other: string): number {
  let row = Array.from({ length: other.length + 1 }, (_, index) => index);
  for (let i = 1; i <= one.length; i++) {
    const next = [i];
    for (let j = 1; j <= other.length; j++) {
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (one[i - 1] === other[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[other.length];
}

/** Ista reč u drugom padežu ili sa ispravljenom slovnom greškom. */
function isSameWord(one: string, other: string): boolean {
  if (one === other) return true;
  const longest = Math.max(one.length, other.length);
  if (Math.min(one.length, other.length) < 4) return false;
  let shared = 0;
  while (shared < longest && one[shared] === other[shared]) shared += 1;
  return (shared >= 4 && shared >= longest * 0.6) || (longest >= 5 && distance(one, other) <= (longest >= 8 ? 2 : 1));
}

/**
 * Koliko reči iz `part` ima u nazivu, ili 0 kad nije dovoljno slično. Bar dve reči moraju da se slažu, i to od početka naziva.
 * U prikazu je na tom mestu samo naziv (`isName`), pa je tamo dovoljna i jedna, ako je to ceo tekst.
 */
function likeness(part: string[], name: string[], isName: boolean): number {
  const left = [...name.entries()];
  const matched: { word: string; index: number }[] = [];
  for (const word of part) {
    const place = left.findIndex(([, other]) => isSameWord(word, other));
    if (place >= 0) matched.push({ word, index: left.splice(place, 1)[0][0] });
  }
  if (matched.length === 0 || Math.min(...matched.map(({ index }) => index)) > 1) return 0;
  if (matched.length >= 2) return matched.length / part.length >= 0.6 ? matched.length : 0;
  return isName && part.length === 1 && part[0].length >= 4 && !GENERAL_WORDS.test(part[0]) ? 1 : 0;
}

/** Delovi rečenice: naziv je obično pre crte, zareza ili zagrade. */
function* partsOf(text: string): Generator<{ start: number; end: number }> {
  const breaks = /\s[—–-]\s|[:;,.()|•·\n"„“”]/g;
  let start = 0;
  for (const { index, 0: mark } of text.matchAll(breaks)) {
    yield { start, end: index };
    start = index + mark.length;
  }
  yield { start, end: text.length };
}

/**
 * Tekst isečen na nazive i ostalo. Isti naziv se u jednom tekstu označava samo prvi put.
 * Prvo se traži tačan naziv, pa sličan, jer model ume da ga skrati ili da mu ispravi slovnu grešku.
 */
export function splitByRefs(text: string, groups: RefGroup[], isName = false): RefPiece[] {
  if (groups.length === 0) return [{ text, groups: [] }];
  const plain = fold(text);
  // Dugačak naziv na kartici model ume da skrati sa tri tačke.
  const cut = /^\s*(.{15,}?)\s*(?:…|\.\.\.)\s*$/.exec(plain)?.[1];
  const shortened = cut ? groups.filter(({ keys }) => keys.some((key) => key.startsWith(cut))) : [];
  if (shortened.length > 0 && shortened.length <= MAX_CHOICES) return [{ text, groups: shortened }];

  const found: { start: number; end: number; groups: RefGroup[] }[] = [];
  const isTaken = (start: number, end: number) => found.some((other) => start < other.end && end > other.start);
  for (const group of groups) {
    for (const key of group.keys) {
      const start = findName(plain, key, isTaken);
      if (start < 0) continue;
      found.push({ start, end: start + key.length, groups: [group] });
      break;
    }
  }
  for (const part of partsOf(text)) {
    const words = wordsOf(plain.slice(part.start, part.end));
    if (words.length === 0 || isTaken(part.start, part.end)) continue;
    const free = groups.filter((group) => !found.some((other) => other.groups.includes(group)));
    const scores = free.map((group) => likeness(words, wordsOf(group.keys[0]), isName));
    const best = Math.max(0, ...scores);
    const closest = free.filter((_, index) => scores[index] === best);
    if (best === 0 || closest.length > MAX_CHOICES) continue;
    const inside = plain.slice(part.start, part.end);
    found.push({ start: part.end - inside.trimStart().length, end: part.start + inside.trimEnd().length, groups: closest });
  }
  found.sort((one, other) => one.start - other.start);
  const pieces: RefPiece[] = [];
  let position = 0;
  for (const { start, end, groups: named } of found) {
    if (start > position) pieces.push({ text: text.slice(position, start), groups: [] });
    pieces.push({ text: text.slice(start, end), groups: named });
    position = end;
  }
  if (position < text.length) pieces.push({ text: text.slice(position), groups: [] });
  return pieces;
}
