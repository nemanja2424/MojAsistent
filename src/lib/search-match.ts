import { plainText } from "./quick-entry.ts";

// Poređenje reči za pretragu. Pismo, kvačice i velika slova nisu važni.

/** Reči iz polja za pretragu, u obliku u kom se porede. */
export const wordsOf = (query: string): string[] => plainText(query).split(/\s+/).filter(Boolean);

/** Svaka reč je negde u tekstu, i kao deo duže reči. Isto radi i `plainSql` u bazi. */
export function hasWords(text: string, words: string[]): boolean {
  const plain = plainText(text);
  return words.every((word) => plain.includes(word));
}

const MIN_CLOSE = 4;
const CLOSE_SHARE = 0.5;

const trigrams = (word: string) => {
  const padded = `  ${word} `;
  return new Set(Array.from({ length: padded.length - 2 }, (_, index) => padded.slice(index, index + 3)));
};

function isClose(word: string, other: string): boolean {
  const wanted = trigrams(word);
  const found = trigrams(other);
  return [...wanted].filter((part) => found.has(part)).length / wanted.size >= CLOSE_SHARE;
}

/** Za slovnu grešku i drugi padež: „zubra“ i „zubaru“ nalaze „zubar“. Kratke reči moraju da se poklope. */
export function isCloseTo(text: string, words: string[]): boolean {
  if (!words.some((word) => word.length >= MIN_CLOSE)) return false;
  const plain = plainText(text);
  const others = plain.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.every((word) => plain.includes(word) || (word.length >= MIN_CLOSE && others.some((other) => isClose(word, other))));
}

/** Tekst u obliku za poređenje, i za svaki njegov znak mesto u originalu: jedno ćirilično slovo su nekad dva latinična. */
function toPlainMap(text: string): { plain: string; places: number[] } {
  let plain = "";
  const places: number[] = [];
  for (let index = 0; index < text.length; index++) {
    const part = plainText(text[index]);
    plain += part;
    for (let count = 0; count < part.length; count++) places.push(index);
  }
  return { plain, places };
}

/** Delovi teksta redom, sa oznakom koji su nađeni. */
export function splitMatches(input: string, words: string[]): { text: string; isMatch: boolean }[] {
  const text = input.normalize("NFC");
  const { plain, places } = toPlainMap(text);
  const marked = new Set<number>();
  for (const word of words) {
    for (let start = plain.indexOf(word); word && start !== -1; start = plain.indexOf(word, start + word.length)) {
      for (let index = start; index < start + word.length; index++) marked.add(places[index]);
    }
  }
  const parts: { text: string; isMatch: boolean }[] = [];
  for (let index = 0; index < text.length; index++) {
    const isMatch = marked.has(index);
    const last = parts.at(-1);
    if (last?.isMatch === isMatch) last.text += text[index];
    else parts.push({ text: text[index], isMatch });
  }
  return parts;
}

const BEFORE = 40;
const LENGTH = 160;

/** Deo dužeg teksta oko prve nađene reči, bez Markdown oznaka. */
export function snippet(input: string, words: string[]): string {
  const text = input
    .normalize("NFC")
    .replace(/\[([^\]]*)\]\([^)\s]*\)/g, "$1")
    .replace(/[*_`#>|~]+|^\s*[-+]\s/gm, " ")
    .replace(/\s+/g, " ")
    .trim();
  const { plain, places } = toPlainMap(text);
  const found = words.map((word) => plain.indexOf(word)).filter((index) => index !== -1);
  const first = found.length > 0 ? places[Math.min(...found)] : 0;
  // Isečak počinje od cele reči.
  const start = first <= BEFORE ? 0 : text.lastIndexOf(" ", first - BEFORE) + 1;
  const end = start + LENGTH;
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}
