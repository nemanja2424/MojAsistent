import type { Day, Time } from "./day.ts";
import { weekday } from "./day.ts";
import { detectLanguage } from "./chat-text.ts";
import type { Habit, Item } from "./types.ts";

// Glas ume da pročita samo slova, pa se brojevi, vremena i znakovi ovde pretvaraju u reči.

const ONES = [
  "nula", "jedan", "dva", "tri", "četiri", "pet", "šest", "sedam", "osam", "devet", "deset",
  "jedanaest", "dvanaest", "trinaest", "četrnaest", "petnaest", "šesnaest", "sedamnaest", "osamnaest", "devetnaest",
];
const TENS = ["", "", "dvadeset", "trideset", "četrdeset", "pedeset", "šezdeset", "sedamdeset", "osamdeset", "devedeset"];
const HUNDREDS = ["", "sto", "dvesta", "trista", "četiristo", "petsto", "šeststo", "sedamsto", "osamsto", "devetsto"];
const ORDINALS = [
  "nulti", "prvi", "drugi", "treći", "četvrti", "peti", "šesti", "sedmi", "osmi", "deveti", "deseti",
];
const WEEKDAYS = ["ponedeljak", "utorak", "sreda", "četvrtak", "petak", "subota", "nedelja"];
const MONTHS = [
  "januar", "februar", "mart", "april", "maj", "jun", "jul", "avgust", "septembar", "oktobar", "novembar", "decembar",
];

/** Oblik uz broj: 1 sat, 2 sata, 5 sati, 21 sat. */
export function plural(count: number, one: string, few: string, many: string): string {
  const last = count % 10;
  const isTeen = count % 100 > 10 && count % 100 < 20;
  if (last === 1 && !isTeen) return one;
  return last >= 2 && last <= 4 && !isTeen ? few : many;
}

export function numberWords(value: number, isFeminine = false): string {
  if (value >= 1_000_000_000) return [...String(value)].map((digit) => ONES[Number(digit)]).join(" ");
  if (value >= 1_000_000) {
    const millions = Math.floor(value / 1_000_000);
    const name = plural(millions, "milion", "miliona", "miliona");
    return join(millions === 1 ? name : `${numberWords(millions)} ${name}`, value % 1_000_000, isFeminine);
  }
  if (value >= 1000) {
    const thousands = Math.floor(value / 1000);
    const name = plural(thousands, "hiljada", "hiljade", "hiljada");
    return join(thousands === 1 ? "hiljadu" : `${numberWords(thousands, true)} ${name}`, value % 1000, isFeminine);
  }
  if (value >= 100) return join(HUNDREDS[Math.floor(value / 100)], value % 100, isFeminine);
  if (value >= 20) {
    const tens = TENS[Math.floor(value / 10)];
    return value % 10 ? `${tens} ${numberWords(value % 10, isFeminine)}` : tens;
  }
  if (isFeminine && value === 1) return "jedna";
  return isFeminine && value === 2 ? "dve" : ONES[value];
}

const join = (start: string, rest: number, isFeminine: boolean) =>
  rest ? `${start} ${numberWords(rest, isFeminine)}` : start;

/** Redni broj do 99, npr. 25 -> "dvadeset peti". */
export function ordinalWords(value: number): string {
  if (value <= 10) return ORDINALS[value];
  if (value < 20) return `${ONES[value]}i`;
  if (value % 10 === 0) return `${TENS[value / 10]}i`;
  return `${TENS[Math.floor(value / 10)]} ${ORDINALS[value % 10]}`;
}

/** "09:30" -> "devet i trideset", "09:00" -> "devet sati" */
export function timeWords(time: Time): string {
  const [hour, minute] = time.split(":").map(Number);
  if (hour === 0) return minute ? `ponoć i ${numberWords(minute)}` : "ponoć";
  const words = numberWords(hour);
  return minute ? `${words} i ${numberWords(minute)}` : `${words} ${plural(hour, "sat", "sata", "sati")}`;
}

const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ђ: "đ", е: "e", ж: "ž", з: "z", и: "i", ј: "j", к: "k", л: "l", љ: "lj",
  м: "m", н: "n", њ: "nj", о: "o", п: "p", р: "r", с: "s", т: "t", ћ: "ć", у: "u", ф: "f", х: "h", ц: "c", ч: "č",
  џ: "dž", ш: "š",
};
const TO_CYRILLIC = new Map(Object.entries(CYRILLIC).map(([cyrillic, latin]) => [latin, cyrillic]));

/** Tekst iz `toSpoken` ćirilicom, jer Google srpski glas čita ćirilicu. */
export const toCyrillic = (text: string) =>
  text.replace(/dž|lj|nj|[a-zčćđšž]/g, (letter) => TO_CYRILLIC.get(letter) ?? letter);

const LETTERS: Record<string, string> = {
  a: "a", b: "be", c: "ce", č: "če", ć: "će", d: "de", đ: "đe", f: "ef", g: "ge", h: "ha", j: "je", k: "ka", l: "el",
  m: "em", n: "en", p: "pe", q: "ku", r: "er", s: "es", š: "eš", t: "te", v: "ve", w: "duplo ve", x: "iks", z: "ze", ž: "že",
};
const SIGNS: [RegExp, string][] = [
  [/€|\b(?:eur|evra|evro)\b/g, " evra "],
  [/\$/g, " dolara "],
  [/\b(?:rsd|din)\b\.?/g, " dinara "],
  [/(?<=\d\s*)kg\b/g, " kilograma "],
  [/(?<=\d\s*)km\b/g, " kilometara "],
  [/(?<=\d\s*)min\b\.?/g, " minuta "],
  [/%/g, " posto "],
  [/&/g, " i "],
  [/\+/g, " plus "],
  [/@/g, " et "],
  [/#/g, " "],
  [/\bnpr\./g, "na primer"],
  [/\bitd\./g, "i tako dalje"],
  [/\bbr\./g, "broj"],
  [/\btel\./g, "telefon"],
];

/** Tekst u obliku koji glas ume da pročita: mala slova, bez cifara i nepoznatih znakova. */
export function toSpoken(text: string): string {
  let result = text.normalize("NFC").replace(/[\u0400-\u04ff]/g, (letter) => {
    const latin = CYRILLIC[letter.toLowerCase()] ?? "";
    return letter === letter.toLowerCase() ? latin : latin.toUpperCase();
  });
  // PDV -> pe de ve. Ceo naslov velikim slovima se čita normalno.
  if (result !== result.toUpperCase() || !/\s/.test(result.trim())) {
    result = result.replace(/(?<!\p{L})(?!(?:RSD|KG|KM)(?!\p{L}))[BCČĆDĐFGHJKLMNPQRSŠTVWXZŽ]{2,5}(?!\p{L})/gu, (word) =>
      [...word.toLowerCase()].map((letter) => LETTERS[letter]).join(" "),
    );
  }
  result = result.toLowerCase();
  result = result
    .replace(/\b([01]?\d|2[0-3]):([0-5]\d)(?:\s*h\b)?/g, (_, hour, minute) => `${timeWords(`${hour}:${minute}`)} `)
    .replace(/\b([01]?\d|2[0-3])\s*h\b/g, (_, hour) => `${timeWords(`${hour}:00`)} `)
    // Datum: 14.2. ili 14.2.2027.
    .replace(/\b(0?[1-9]|[12]\d|3[01])\.\s?(0?[1-9]|1[0-2])\.(?:\s?(\d{4})\.?)?/g, (_, day, month, year) =>
      `${ordinalWords(Number(day))} ${MONTHS[Number(month) - 1]} ${year ? numberWords(Number(year)) : ""} `,
    )
    // Hiljade: 12.500
    .replace(/\b\d{1,3}(?:\.\d{3})+\b/g, (number) => number.replaceAll(".", ""));
  for (const [pattern, words] of SIGNS) result = result.replace(pattern, words);
  return result
    .replace(/(\d+),(\d+)/g, (_, whole, part) => `${digits(whole)} zarez ${digits(part)}`)
    // Tačka iza broja je redni broj samo kad se rečenica nastavlja.
    .replace(/\b(\d{1,2})\.(?=\s*\p{Ll})/gu, (_, number) => ordinalWords(Number(number)))
    .replace(/\d+/g, (number) => ` ${digits(number)} `)
    .replaceAll("ß", "s")
    .replace(/w/g, "v")
    .replace(/x/g, "ks")
    .replace(/y/g, "i")
    .replace(/q/g, "k")
    .replace(/[()[\]{}/\\|–—\n"„“”]+/g, ", ")
    // Strana slova ostaju bez kvačica, a naša ih zadržavaju.
    .replace(/[^a-zčćđšž]/g, (letter) => letter.normalize("NFD")[0])
    .replace(/[^a-zčćđšž .,?!:;-]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,?!:;])/g, "$1")
    .replace(/,(?:\s*,)+/g, ",")
    .replace(/,\s*([.?!])/g, "$1")
    .replace(/^[\s.,?!:;-]+/, "")
    .trim();
}

/** Nula na početku i dugačak broj, npr. telefon, čitaju se cifru po cifru. */
const digits = (number: string) =>
  (number.length > 1 && number.startsWith("0")) || number.length > 7
    ? [...number].map((digit) => ONES[Number(digit)]).join(", ")
    : numberWords(Number(number));

/** Deo koji se čita odjednom. `target` je red na ekranu koji se tada ističe. */
export type SpeechPart = { text: string; target?: string; isEnglish?: boolean };

export const itemTarget = (id: string) => `stavka-${id}`;
export const habitTarget = (id: string) => `navika-${id}`;

const sentence = (text: string) => (/[.?!]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

function itemPart(item: Item): SpeechPart {
  const kind = item.kind === "decision" ? "Odluka: " : "";
  const end = item.endTime && ` do ${timeWords(item.endTime)}`;
  const time = item.dueTime && (end ? `Od ${timeWords(item.dueTime)}${end}, ` : `U ${timeWords(item.dueTime)}, `);
  return { text: sentence(`${time ?? ""}${kind}${item.title}`), target: itemTarget(item.id) };
}

const countTasks = (count: number) => `${numberWords(count, true)} ${plural(count, "stavka", "stavke", "stavki")}`;

/** Sve što se čita na ekranu Danas, istim redom kojim je i prikazano. */
export function readToday(today: Day, current: Item[], habits: Habit[]): SpeechPart[] {
  const date = `${ordinalWords(Number(today.slice(8)))} ${MONTHS[Number(today.slice(5, 7)) - 1]}`;
  const openHabits = habits.filter((habit) => !habit.days.includes(today));
  const parts: SpeechPart[] = [{ text: `Danas je ${WEEKDAYS[weekday(today) - 1]}, ${date}.` }];
  if (current.length > 0) {
    parts.push({ text: `Za danas je ostalo: ${countTasks(current.length)}.` }, ...current.map(itemPart));
  } else {
    parts.push({ text: "Za danas nema više obaveza." });
  }
  if (openHabits.length > 0) {
    parts.push(
      { text: "Navike koje te još čekaju." },
      ...openHabits.map((habit) => ({ text: sentence(habit.name), target: habitTarget(habit.id) })),
    );
  }
  parts.push({ text: "To je sve za danas." });
  return parts;
}

/** Najduži deo Rajkinog odgovora koji se čita odjednom. */
const MAX_PART = 300;

/** Markdown bez oznaka. Svaki red postaje rečenica, a kod i adrese se preskaču. */
function plainAnswer(markdown: string, isEnglish: boolean): string {
  return markdown
    .replace(/^ *(```|~~~) *(\w*)[^\n]*\n[\s\S]*?(?:^ *\1 *$|(?![\s\S]))/gm, (_, fence, language) => {
      const isVisual = language === "prikaz" || language === "mermaid";
      if (isEnglish) return isVisual ? "The chart is in the message.\n" : "The code is in the message.\n";
      return isVisual ? "Prikaz je u poruci.\n" : "Kod je u poruci.\n";
    })
    // Oznaka izvora posle tvrdnje: ([nbs.rs](https://...))
    .replace(/ ?\((?:\[[^\]]+\]\([^)]*\)[,; ]*)+\)/g, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "link")
    .split("\n")
    .filter((line) => !/^[\s|:*_-]*$/.test(line)) // prazni redovi i crte, i one ispod zaglavlja tabele
    .map((line) =>
      line
        .replace(/^[\s>]*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?)?/, "")
        .replace(/^(\d+)[.)]\s+/, "$1: ")
        .replace(/^\||\|\s*$/g, "")
        .replace(/\s*\|\s*/g, ", ")
        .replace(/\*\*|__|~~|`/g, "")
        .replace(/(?<![\p{L}\p{N}])[*_](?=\S)|(?<=\S)[*_](?![\p{L}\p{N}])/gu, "")
        .trim(),
    )
    .filter((line) => /[\p{L}\p{N}]/u.test(line))
    .map((line) => (/[.?!:;,]$/.test(line) ? line : `${line}.`))
    .join(" ");
}

/** Rajkin odgovor u delovima do MAX_PART znakova, podeljen na kraju rečenice kad god može. */
export function readAnswer(markdown: string, isEnglish = detectLanguage(markdown) === "en"): SpeechPart[] {
  const parts: string[] = [];
  let part = "";
  const add = (piece: string) => {
    if (part && part.length + piece.length + 1 > MAX_PART) {
      parts.push(part);
      part = "";
    }
    part = part ? `${part} ${piece}` : piece;
  };
  for (const piece of plainAnswer(markdown, isEnglish).split(/(?<=[.?!])\s+(?=[\p{Lu}\p{N}„"])/u)) {
    if (piece.length <= MAX_PART) add(piece);
    else for (const words of piece.match(new RegExp(`.{1,${MAX_PART}}(?:\\s|$)|.{1,${MAX_PART}}`, "gsu")) ?? []) add(words.trim());
  }
  if (part) parts.push(part);
  return parts.map((text) => ({ text, isEnglish }));
}

const SENTENCE_END = /[.?!…]["”“)]*\s+(?=[\p{Lu}„"])|\n+/gu;
const CODE_START = /^ *(?:```|~~~)/m;
const CODE = /^ *(```|~~~)[^\n]*\n[\s\S]*?^ *\1 *$\n?/m;

/** Dokle odgovor koji još stiže može da se čita, od mesta `from`: cele rečenice, do MAX_PART znakova. Vraća `from` dok nema nijedne. */
export function findSpokenEnd(answer: string, from: number, isDone: boolean): number {
  const rest = answer.slice(from);
  const code = rest.search(CODE_START);
  // Blok koda se preskače ceo, pa se čeka da se zatvori.
  if (code === 0) return isDone && !CODE.test(rest) ? answer.length : from + (CODE.exec(rest)?.[0].length ?? 0);
  const text = code > 0 ? rest.slice(0, code) : rest;
  const isWhole = isDone || code > 0;
  if (isWhole && text.length <= MAX_PART) return from + text.length;
  let end = 0;
  for (const match of text.matchAll(SENTENCE_END)) {
    const next = match.index + match[0].length;
    if (end > 0 && next > MAX_PART) break;
    end = next;
  }
  return from + (end === 0 && isWhole ? text.length : end);
}
