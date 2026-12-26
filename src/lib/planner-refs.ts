import type { Day } from "./day.ts";
import { toLatin } from "./latin.ts";
import { toPlain } from "./quick-entry.ts";
import type { ItemStatus } from "./types";

// Nazivi obaveza i navika u Rajkinom odgovoru koji mogu da se dodirnu. Model o tome ne zna ništa: aplikacija
// pamti šta mu je dala, pa te nazive traži u onome što je napisao.

/** Obaveza ili navika koju je Rajka dobila. `name` je naziv kakav je tada bio. */
export type PlannerRef = { kind: "task" | "habit"; id: string; name: string };

/** Ista, kako stoji sada. Status i dan ima samo obaveza. */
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

export type RefPiece = { text: string; group: RefGroup | null };

const isLetter = (character: string | undefined) => character !== undefined && /[\p{L}\p{N}]/u.test(character);

/** Mesto cele reči ili izraza koje još nije zauzeto, ili -1. */
function findName(plain: string, key: string, isTaken: (start: number, end: number) => boolean): number {
  for (let start = plain.indexOf(key); start >= 0; start = plain.indexOf(key, start + 1)) {
    const end = start + key.length;
    if (!isLetter(plain[start - 1]) && !isLetter(plain[end]) && !isTaken(start, end)) return start;
  }
  return -1;
}

/** Tekst isečen na nazive i ostalo. Isti naziv se u jednom tekstu označava samo prvi put. */
export function splitByRefs(text: string, groups: RefGroup[]): RefPiece[] {
  const plain = fold(text);
  // Dugačak naziv na kartici model ume da skrati sa tri tačke.
  const cut = /^\s*(.{15,}?)\s*(?:…|\.\.\.)\s*$/.exec(plain)?.[1];
  const shortened = cut ? groups.filter(({ keys }) => keys.some((key) => key.startsWith(cut))) : [];
  if (shortened.length === 1) return [{ text, group: shortened[0] }];

  const found: { start: number; end: number; group: RefGroup }[] = [];
  const isTaken = (start: number, end: number) => found.some((other) => start < other.end && end > other.start);
  for (const group of groups) {
    for (const key of group.keys) {
      const start = findName(plain, key, isTaken);
      if (start < 0) continue;
      found.push({ start, end: start + key.length, group });
      break;
    }
  }
  found.sort((one, other) => one.start - other.start);
  const pieces: RefPiece[] = [];
  let position = 0;
  for (const { start, end, group } of found) {
    if (start > position) pieces.push({ text: text.slice(position, start), group: null });
    pieces.push({ text: text.slice(start, end), group });
    position = end;
  }
  if (position < text.length) pieces.push({ text: text.slice(position), group: null });
  return pieces;
}
