import {
  addDays, addMonths, calendarDate, endOfMonth, makeDay, startOfWeek, timeOrder, weekday,
  type Day, type Time,
} from "./day";
import { firstOccurrence, toRule, type RepeatChoice, type RepeatKind } from "./repeat";
import type { Area, ItemKind } from "./types";

export type QuickEntryContext = {
  /** Dan koji traje (posle ponoći je to još prethodni datum). */
  today: Day;
  /** Stvarni datum i vreme u ovom trenutku. */
  now: { date: Day; time: Time };
  dayEndsAt: Time;
  areas: Area[];
  /** Dan je već izabran, pa se iz teksta čita samo vreme. */
  day?: Day;
  /** false: reči koje liče na datum, odnosno vreme, ostaju u nazivu. */
  dates?: boolean;
  times?: boolean;
};

export type QuickEntry = {
  kind: ItemKind;
  title: string;
  areaId: string | null;
  dueDate: Day | null;
  dueTime: Time | null;
  endTime: Time | null;
  repeat: RepeatChoice | null;
};

// Diktiranje na Androidu ume da ispiše ćirilicu.
const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ђ: "đ", е: "e", ж: "ž", з: "z", и: "i", ј: "j", к: "k", л: "l", љ: "lj", м: "m",
  н: "n", њ: "nj", о: "o", п: "p", р: "r", с: "s", т: "t", ћ: "ć", у: "u", ф: "f", х: "h", ц: "c", ч: "č", џ: "dž", ш: "š",
};
const PLAIN: Record<string, string> = { č: "c", ć: "c", š: "s", ž: "z", đ: "d" };

function toLatin(text: string): string {
  return text.normalize("NFC").replace(/\p{Script=Cyrillic}/gu, (letter) => {
    const lower = letter.toLowerCase();
    const latin = CYRILLIC[lower];
    if (!latin) return letter;
    return letter === lower ? latin : latin[0].toUpperCase() + latin.slice(1);
  });
}

/** Mala slova bez kvačica. Dužina ostaje ista, pa se pronađeno mesto može iseći i iz originala. */
function toPlain(text: string): string {
  let plain = "";
  for (let index = 0; index < text.length; index++) {
    const lower = text[index].toLowerCase();
    plain += PLAIN[lower] ?? (lower.length === 1 ? lower : text[index]);
  }
  return plain;
}

/** Za poređenje teksta bez obzira na pismo, kvačice i velika slova. */
export const plainText = (text: string) => toPlain(toLatin(text));

/** Cela reč ili izraz, a ne deo duže reči. */
const phrase = (source: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, "gu");
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const NUMBERS: Record<string, number> = {
  jedan: 1, jednu: 1, dva: 2, dve: 2, tri: 3, cetiri: 4, pet: 5, sest: 6, sedam: 7, osam: 8, devet: 9, deset: 10,
  jedanaest: 11, dvanaest: 12, petnaest: 15, dvadeset: 20, trideset: 30,
};
const NUMBER = `\\d{1,3}|${Object.keys(NUMBERS).join("|")}`;
const toNumber = (text: string) => NUMBERS[text] ?? Number(text);

const MONTH_KEYS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"];
const MONTH =
  "januara?|februara?|marta?|aprila?|maja?|juna?|juni|jula?|juli|avgusta?|septemb(?:ar|ra)|oktob(?:ar|ra)|novemb(?:ar|ra)|decemb(?:ar|ra)|jan|feb|mar|apr|avg|sept?|okt|nov|dec";

const WEEKDAY: Record<string, number> = {
  ponedeljak: 1, utorak: 2, sreda: 3, sredu: 3, cetvrtak: 4, petak: 5, subota: 6, subotu: 6, nedelja: 7, nedelju: 7,
};
const WEEKDAY_GENITIVE: Record<string, number> = {
  ponedeljka: 1, utorka: 2, srede: 3, cetvrtka: 4, petka: 5, subote: 6, nedelje: 7,
};
const WEEKDAY_INSTRUMENTAL: Record<string, number> = {
  ponedeljkom: 1, utorkom: 2, sredom: 3, cetvrtkom: 4, petkom: 5, subotom: 6, nedeljom: 7,
};
const ANY_WEEKDAY: Record<string, number> = { ...WEEKDAY, ...WEEKDAY_GENITIVE, ...WEEKDAY_INSTRUMENTAL };
const EVERY = "svak(?:i|u|e|oga|og)";
const NEXT = "(?:sledec|naredn|iduc)(?:i|a|u|e|eg|og)";

const HOUR_WORD = "sati|sata|sat|casova|casa|cas";
// "u 3 navrata" i "3.5 km" nisu ni vreme ni datum.
const NOT_UNIT =
  "(?!\\s*(?:(?:dana?|nedelj\\p{L}+|mesec\\p{L}*|godin\\p{L}+|puta?|navrata|minut\\p{L}*|min|sekund\\p{L}*|km|kg|gb|din\\p{L}*|evra|eur|stran\\p{L}+|kom\\p{L}*|osob\\p{L}+|ljudi)(?!\\p{L})|[%€$]))";
const PM = "popodne|poslepodne|posle\\s+podne|uvece";
const AM = "ujutru|ujutro|izjutra|prepodne|pre\\s+podne|nocu|posle\\s+ponoci|iza\\s+ponoci";

const CUT = "\uE000"; // oznaka isečenog teksta, da se delovi oko njega ne spoje u novi izraz

const clock = (minutes: number): Time =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

function minutesOf(hour: number, minute: number): number | null {
  if (!(hour >= 0 && hour <= 24 && minute >= 0 && minute < 60) || (hour === 24 && minute > 0)) return null;
  return (hour % 24) * 60 + minute;
}

export function parseQuickEntry(input: string, context: QuickEntryContext): QuickEntry {
  const { today, now, dayEndsAt, areas } = context;
  let text = toLatin(input);
  let plain = toPlain(text);

  /** Prvi pogodak koji `accept` prihvati seče se iz naziva; "keep" ga prihvata, ali ostavlja u nazivu. */
  let current = ""; // tekst pogotka koji se upravo proverava
  function take(pattern: RegExp, accept: (match: RegExpExecArray) => boolean | "keep"): boolean {
    for (const match of plain.matchAll(pattern)) {
      current = match[0];
      const result = accept(match);
      if (!result) continue;
      if (result === true) {
        const end = match.index + match[0].length;
        const gap = CUT.repeat(match[0].length);
        text = text.slice(0, match.index) + gap + text.slice(end);
        plain = plain.slice(0, match.index) + gap + plain.slice(end);
      }
      return true;
    }
    return false;
  }

  // --- vrsta ---
  let kind: ItemKind = "task";
  take(/^\s*odluka(?![\p{L}\p{N}])\s*:?/gu, () => {
    kind = "decision";
    return true;
  });

  // --- oblast: "#fakultet", "fakultet: ..." ili ime oblasti pomenuto u tekstu ---
  let areaId: string | null = null;
  const areaNames = areas
    .filter((area) => !area.archived)
    .map((area) => ({ id: area.id, name: toPlain(area.name.normalize("NFC")) }));
  take(/#([\p{L}\p{N}]+)/gu, ([, tag]) => {
    const area = areaNames.find(({ name }) => name.replace(/[^\p{L}\p{N}]/gu, "").startsWith(tag));
    if (area) areaId = area.id;
    return Boolean(area);
  });
  for (const { id, name } of areaNames) {
    if (areaId) break;
    const first = name.split(/\s+/)[0];
    const isUnique = areaNames.filter((other) => other.name.split(/\s+/)[0] === first).length === 1;
    const names = [name, ...(isUnique && first.length >= 3 ? [first] : [])].map(escapeRegExp).join("|");
    if (
      take(new RegExp(`^[\\s${CUT}]*(?:${names})\\s*:`, "gu"), () => true) ||
      take(phrase(names), () => "keep")
    ) {
      areaId = id;
    }
  }

  // --- datum ---
  let date: Day | null = null;
  let isToday = false;
  let dateText = "";
  // Objekat, a ne promenljive, jer se popunjava iz funkcija koje prima `take`.
  const recurring = { repeat: null as RepeatChoice | null, isEveryWeek: false, from: today };
  const setRepeat = (kind: RepeatKind, days: number[] = [], monthDay: number | null = null) => {
    recurring.repeat = { kind, days, monthDay, endsOn: null };
    return true;
  };
  const set = (day: Day | null) => {
    date = day;
    if (day) dateText = current;
    return day !== null;
  };
  /** Bez godine: prvi takav datum od danas pa nadalje. */
  const nextDate = (month: number, dayOfMonth: number): Day | null => {
    const year = Number(today.slice(0, 4));
    for (let offset = 0; offset <= 8; offset++) {
      const day = makeDay(year + offset, month, dayOfMonth);
      if (day && day >= today) return day;
    }
    return null;
  };
  const inWeekAfter = (day: number) => addDays(startOfWeek(today), 6 + day);

  if (context.day) {
    date = context.day;
  } else if (context.dates !== false) {
    // --- ponavljanje: "svakog utorka i četvrtka", "petkom", "svakog 15. u mesecu", "svaki dan" ---
    const names = Object.keys(ANY_WEEKDAY).join("|");
    const instrumental = Object.keys(WEEKDAY_INSTRUMENTAL).join("|");
    const setWeekdays = ([matched]: RegExpExecArray) => {
      const days = [...new Set([...matched.matchAll(phrase(names))].map(([name]) => ANY_WEEKDAY[name]))].sort();
      recurring.isEveryWeek = matched === "svake nedelje";
      return setRepeat(days.length > 1 ? "days" : "weekly", days);
    };
    const isMonthDay = (value: number) => value >= 1 && value <= 31;
    void (
      take(phrase(`radnim\\s+danima|${EVERY}\\s+radn(?:i|og)\\s+dana?`), () => setRepeat("workdays")) ||
      take(phrase(`${EVERY}\\s+dana?|svakodnevno`), () => setRepeat("daily")) ||
      take(
        phrase(`svakog\\s+(\\d{1,2}|prvog)(?:\\.|\\s?-?og)?(?:\\s+u\\s+mesecu)?(?!\\.?\\s*(?:${MONTH})(?!\\p{L}))${NOT_UNIT}`),
        ([, d]) => {
          const monthDay = d === "prvog" ? 1 : Number(d);
          return isMonthDay(monthDay) && setRepeat("monthly", [], monthDay);
        },
      ) ||
      take(phrase("(?:(\\d{1,2})\\.?\\s+)?svakog\\s+meseca(?:\\s+(\\d{1,2})\\.)?"), ([, a, b]) => {
        const monthDay = Number(a ?? b ?? today.slice(8));
        return isMonthDay(monthDay) && setRepeat("monthly", [], monthDay);
      }) ||
      take(phrase(`${EVERY}\\s+(?:${names})(?:(?:\\s*,\\s*|\\s+i\\s+)(?:${EVERY}\\s+)?(?:${names}))*`), setWeekdays) ||
      take(phrase(`(?:${instrumental})(?:(?:\\s*,\\s*|\\s+i\\s+)(?:${instrumental}))*`), setWeekdays)
    );

    let hasNumericDate =
      // 14.2. | 14.2 | 14. 2. 2027. | 14.2.27
      take(
        new RegExp(
          `(?<![\\p{L}\\p{N}])(?<!\\d\\.)(?:(?:za|do|od|dana)\\s+)?(\\d{1,2})\\.(\\s?)(\\d{1,2})(\\.\\s?(20\\d{2})\\.?|\\.(\\d{2})\\.?|\\.)?(?![\\p{L}\\p{N}])(?!\\.\\d)${NOT_UNIT}`,
          "gu",
        ),
        (match) => {
          const [, dayOfMonth, space, month, rest, year, shortYear] = match;
          if (!rest) {
            if (space) return false; // "2. 3" bez tačke na kraju nije datum
            if (month.length === 2 && /(?<!\p{L})u\s+$/u.test(plain.slice(0, match.index))) return false; // "u 10.10" je vreme
          }
          const fullYear = year ? Number(year) : shortYear ? 2000 + Number(shortYear) : null;
          return set(
            fullYear
              ? makeDay(fullYear, Number(month), Number(dayOfMonth))
              : nextDate(Number(month), Number(dayOfMonth)),
          );
        },
      ) ||
      // 14. februara | 14 februar 2027 | 14. feb
      take(phrase(`(?:(?:za|do|od)\\s+)?(\\d{1,2})(\\.?)\\s*(${MONTH})(?:\\.?\\s+(20\\d{2})\\.?)?`), ([, d, dot, name, year]) => {
        if (!dot && name.length <= 4 && !/^(maja?|juna?|juni|jula?|juli|mart)$/.test(name)) return false; // "5 nov..."
        const month = MONTH_KEYS.indexOf(name.slice(0, 3)) + 1;
        return set(year ? makeDay(Number(year), month, Number(d)) : nextDate(month, Number(d)));
      });

    // 15. sledećeg meseca | sledećeg meseca
    hasNumericDate ||= take(phrase(`(?:(?:do|od)\\s+)?(?:(\\d{1,2})\\.?\\s+)?${NEXT}\\s+meseca`), ([, d]) => {
      const first = addMonths(`${today.slice(0, 8)}01`, 1);
      return set(makeDay(Number(first.slice(0, 4)), Number(first.slice(5, 7)), Number(d ?? 1)));
    });
    // do 15. | 15-og
    hasNumericDate ||= take(
      /(?<![\p{L}\p{N}])(?:do\s+(\d{1,2})\.(?=\s*(?:$|,|u\s))|(?:(?:do|od|za)\s+)?(\d{1,2})\s?-?og(?!\p{L}))/gu,
      ([, a, b]) => {
        const dayOfMonth = Number(a ?? b);
        for (let offset = 0; offset <= 2; offset++) {
          const first = addMonths(`${today.slice(0, 8)}01`, offset);
          const day = makeDay(Number(first.slice(0, 4)), Number(first.slice(5, 7)), dayOfMonth);
          if (day && day >= today) return set(day);
        }
        return false;
      },
    );

    const weekdayPattern = phrase(
      `(?:(u|za|do|od)\\s+)?(?:(ovaj|ovu|ove|ovog|${NEXT})\\s+)?(${[...Object.keys(WEEKDAY), ...Object.keys(WEEKDAY_GENITIVE)].join("|")})`,
    );
    if (hasNumericDate) {
      // "u petak 14.2.": dan se seče samo ako odgovara datumu. Ako ne odgovara, ostaje da se vidi greška.
      take(weekdayPattern, ([, , , name]) => (WEEKDAY[name] ?? WEEKDAY_GENITIVE[name]) === weekday(date!));
    } else {
      let isWeekEnd = false;
      const isNextWeek = take(phrase(`(?:(do\\s+kraja|za|do|od)\\s+)?${NEXT}\\s+(?:nedelje|sedmice)`), ([, preposition]) => {
        isWeekEnd = preposition?.endsWith("kraja") ?? false;
        return true;
      });
      const found =
        take(phrase("(?:(?:za|do|od)\\s+)?(danas|sutra|prekosutra|preksutra)"), ([, name]) => {
          isToday = name === "danas";
          return set(addDays(today, isToday ? 0 : name === "sutra" ? 1 : 2));
        }) ||
        // za 2 dana | za nedelju dana | za tri meseca
        take(
          phrase(
            `(?:za|kroz)\\s+(?:(${NUMBER})\\s+)?(dana?|nedelj[uea]|sedmic[ue]|sedmica|mesec|meseca|meseci|godin[uea])(\\s+dana)?`,
          ),
          ([, count, unit, dana]) => {
            // "za nedelju" bez "dana" je dan u nedelji, a "za dan" nije rok.
            const isSingle = (/^(nedelju|sedmicu)$/.test(unit) && dana) || unit === "mesec" || unit === "godinu";
            if (!count && !isSingle) return false;
            const amount = count ? toNumber(count) : 1;
            if (unit.startsWith("dan")) return set(addDays(today, amount));
            if (/^(nedelj|sedmic)/.test(unit)) return set(addDays(today, amount * 7));
            return set(addMonths(today, unit.startsWith("godin") ? amount * 12 : amount));
          },
        ) ||
        take(phrase("(?:do\\s+kraja|krajem)\\s+(nedelje|sedmice|meseca|godine)"), ([, unit]) =>
          set(
            unit === "meseca" ? endOfMonth(today)
            : unit === "godine" ? `${today.slice(0, 4)}-12-31`
            : addDays(startOfWeek(today), 6),
          ),
        ) ||
        take(phrase(`(?:(za|do|preko)\\s+)?(?:(ovaj|ovog|${NEXT})\\s+)?vikenda?`), ([, preposition, which]) => {
          if (!preposition && !which) return false;
          if (which && !which.startsWith("ov")) return set(inWeekAfter(6));
          return set(weekday(today) === 7 ? today : addDays(startOfWeek(today), 5));
        }) ||
        take(weekdayPattern, (match) => {
          const [, preposition, which, name] = match;
          const day = WEEKDAY[name] ?? WEEKDAY_GENITIVE[name];
          const before = plain.slice(0, match.index);
          if (/svak\p{L}+\s+$/u.test(before)) return false; // "svaki petak" je ponavljanje
          if (which === "ove" && name === "nedelje") return false; // tokom ove nedelje, bez određenog dana
          if (name in WEEKDAY_GENITIVE && !which && preposition !== "do" && preposition !== "od") return false;
          if (name === "nedelja" && new RegExp(`(?:${NUMBER})\\s+$`, "u").test(before)) return false;
          if (isNextWeek || (which && !which.startsWith("ov"))) return set(inWeekAfter(day));
          const distance = (day - weekday(today) + 7) % 7;
          return set(addDays(today, distance === 0 && !which ? 7 : distance));
        });
      if (!found && isNextWeek) set(inWeekAfter(isWeekEnd ? 7 : 1));
    }
  }

  if (recurring.repeat && date !== null) {
    // Uz ponavljanje je "do 31.5." kraj, a svaki drugi datum početak.
    if (/^do\s/.test(dateText)) recurring.repeat.endsOn = date;
    else recurring.from = date;
    // "svake nedelje u petak"
    if (recurring.isEveryWeek && recurring.from === date) recurring.repeat.days = [weekday(date)];
    date = null;
  }

  // --- vreme ---
  let start: number | null = null;
  let end: number | null = null;
  let isMidnight = false; // ponoć na kraju dana, pa je datum već sledeći
  if (context.dates !== false && context.times !== false) {
    let isBare = false; // "u 3", bez "h" i minuta
    const extraMinutes = (value: string | undefined) => (!value ? 0 : value === "po" ? 30 : toNumber(value));
    const setTime = (from: number | null, to: number | null = null, bare = false) => {
      if (from === null) return false;
      start = from;
      end = to;
      isBare = bare;
      return true;
    };

    // za 2 sata | za sat vremena | za 30 minuta
    const isRelative =
      date === null &&
      take(phrase(`za\\s+(?:(${NUMBER})\\s*)?(h|sat|sata|sati|minuta?|min)(?:\\s+vremena)?`), ([, count, unit]) => {
        if (!count && unit !== "sat") return false;
        if (unit === "h" && toNumber(count) > 5) return false; // "zakaži za 15h" je vreme, a ne trajanje
        const [hour, minute] = now.time.split(":").map(Number);
        const total = hour * 60 + minute + (count ? toNumber(count) : 1) * (unit.startsWith("m") ? 1 : 60);
        date = addDays(now.date, Math.floor(total / 1440));
        return setTime(total % 1440);
      });

    if (!isRelative) {
      const found =
        // od 15 do 17h | 15-17h | 15:00-16:30 | u 15 do 8
        take(
          phrase(
            `(?:(od|u)\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(h|sati|casova)?\\s*(-|–|—|do)\\s*(\\d{1,2})(?::(\\d{2}))?(?:\\s*(h|sati|casova))?${NOT_UNIT}(?!\\.\\d)`,
          ),
          ([, preposition, h1, m1, unit1, separator, h2, m2, unit2]) => {
            const isExplicit = Boolean(m1 || unit1 || m2 || unit2);
            const from = minutesOf(Number(h1), Number(m1 ?? 0));
            const to = minutesOf(Number(h2), Number(m2 ?? 0));
            if (from === null || to === null) return false;
            if (preposition === "u" && separator === "do" && !m1 && !unit1) {
              if (![5, 10, 15, 20, 25].includes(Number(h1)) || m2) return false;
              return setTime((to - Number(h1) + 1440) % 1440, null, !unit2);
            }
            if (!isExplicit && (separator === "do" ? preposition !== "od" : !preposition)) return false;
            if (!preposition && !m1 && Number(h1) < 6) return false; // "3-4h" je trajanje
            return setTime(from, to, !isExplicit);
          },
        ) ||
        // u pola 8
        take(phrase(`u\\s+pola\\s+(${NUMBER})(?:\\s*h)?${NOT_UNIT}`), ([, hour]) => {
          const value = toNumber(hour);
          return value >= 1 && value <= 24 && setTime(value * 60 - 30, null, value <= 12);
        }) ||
        // 15h | u 15:30 | 15h30 | u 8 sati i 15
        take(
          phrase(
            `(?:(u|za|od|do|oko|posle|pre|iza)\\s+)?(\\d{1,2})(?::(\\d{2})|h(\\d{2})|\\s*h|\\s+(${HOUR_WORD}))(?:\\s+i\\s+(\\d{2}|po|petnaest|trideset))?`,
          ),
          ([, preposition, hour, minute, minuteAfterH, hourWord, extra]) => {
            if (!preposition && (hourWord || (!minute && Number(hour) < 6))) return false; // "2 sata", "2h" je trajanje
            if (preposition === "za" && !minute && Number(hour) < 6) return false;
            const from = minutesOf(Number(hour), Number(minute ?? minuteAfterH ?? extraMinutes(extra)));
            if (!setTime(from)) return false;
            // "posle 15h" nije isto što i "u 15h", pa ostaje zapisano u nazivu.
            return preposition && /^(oko|posle|pre|iza)$/.test(preposition) ? "keep" : true;
          },
        ) ||
        take(phrase("u\\s+(podne|ponoc)"), ([, name]) => {
          isMidnight = name === "ponoc";
          return setTime(isMidnight ? 0 : 720);
        }) ||
        // u 7 | u 14.30 | u osam | u 8 i 15
        take(
          phrase(
            `u\\s+(${NUMBER})(?:\\.(\\d{2}))?(?:\\s+(?:${HOUR_WORD}))?(?:\\s+i\\s+(\\d{2}|po|petnaest|trideset))?${NOT_UNIT}(?!\\.\\s*[\\p{L}\\p{N}])`,
          ),
          ([, hour, minute, extra]) =>
            !/^(jednu|dve)$/.test(hour) && // "u dve prodavnice"
            setTime(minutesOf(toNumber(hour), Number(minute ?? extraMinutes(extra))), null, !minute),
        ) ||
        // 8 uveče
        take(phrase(`(\\d{1,2})(?=\\s+(?:${PM}|${AM}))`), ([, hour]) => setTime(minutesOf(Number(hour), 0)));

      if (found) {
        let isNight = phrase("veceras").test(plain);
        const isPm =
          take(phrase(PM), ([name]) => {
            isNight ||= name === "uvece";
            return true;
          }) || isNight;
        const isAm = !isPm && take(phrase(AM), () => true);
        const shift = (value: number | null) => {
          if (value === null) return null;
          if (isNight && value >= 720 && value < 780) return value - 720; // "12 uveče"
          if (isPm) return value < 720 ? value + 720 : value;
          // "u 3" je skoro uvek 15:00. Za 03:00 se piše "u 3h" ili "u 3 ujutru".
          return isBare && !isAm && value >= 60 && value < 300 ? value + 720 : value;
        };
        const wasNoon = start !== null && start >= 720;
        start = shift(start);
        end = shift(end);
        isMidnight ||= wasNoon && start !== null && start < 60;
        // "od 4 do 6" popodne
        if (isBare && start !== null && end !== null && end < start && end + 720 > start) end += 720;
      }
    }
  }

  // "večeras" nosi i deo dana, pa se seče samo kad je vreme poznato.
  if (context.dates !== false && take(phrase("veceras"), () => start !== null || "keep") && date === null) {
    date = today;
    isToday = true;
  }

  const dueTime = start === null ? null : clock(start);
  if (recurring.repeat) {
    const { repeat, from } = recurring;
    const hasPassed = dueTime !== null && from === today && timeOrder(dueTime, dayEndsAt) < timeOrder(now.time, dayEndsAt);
    // Za prvi termin pravilo mora da ima tačan dan, a kod "weekly" ga inače daje datum.
    const rule = toRule({ ...repeat, kind: repeat.kind === "weekly" ? "days" : repeat.kind }, from);
    date = calendarDate(firstOccurrence(rule, hasPassed ? addDays(from, 1) : from), dueTime, dayEndsAt);
  } else if (isMidnight) {
    date = addDays(date ?? today, 1);
  } else if (context.day) {
    date = calendarDate(context.day, dueTime, dayEndsAt);
  } else if (dueTime && (date === null || isToday)) {
    const hasPassed = timeOrder(dueTime, dayEndsAt) < timeOrder(now.time, dayEndsAt);
    date = calendarDate(date === null && hasPassed ? addDays(today, 1) : today, dueTime, dayEndsAt);
  }

  const title = text
    .replace(new RegExp(`${CUT}+`, "gu"), " ")
    .replace(/(^|\s)[.,;]+(?=\s|$)/g, "$1")
    .replace(/\s+([,.;])/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:.–-]+|[\s,;:–-]+$/g, "");

  return {
    kind,
    title: title.charAt(0).toUpperCase() + title.slice(1),
    areaId,
    dueDate: date,
    dueTime,
    endTime: end === null || start === null ? null : clock(end),
    repeat: recurring.repeat,
  };
}
