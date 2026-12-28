import "server-only";
import { findChats, getChats } from "./chats";
import { chatName } from "./chat-text";
import type { Day } from "./day";
import { getArchivedHabits, getHabits } from "./habits";
import { describeSchedule } from "./habit-schedule";
import { findCloseItems, searchItems, type FoundItem } from "./items";
import { getMemories } from "./memory";
import { findPlaces, type Place } from "./places";
import { firstOfSeries, getReminders } from "./reminders";
import { countFilters, type SearchFilters, type Where } from "./search";
import { hasWords, isCloseTo, snippet, wordsOf } from "./search-match";
import type { User } from "./session";
import { getAreas, getHasChannels, getNow, getRajkaSettings } from "./settings";
import { habitTarget } from "./speech";
import type { Area, Reminder } from "./types";
import { withoutVisuals } from "./visuals";

// Jedna pretraga za celu aplikaciju. Svaki deo sam pazi šta ovaj nalog sme da vidi.

/** `isClose`: tačnog pogotka nema, pa su ovo slični nazivi. */
type Group<T> = { list: T[]; isClose: boolean };

export type FoundRow = { key: string; title: string; about: string; href: string };
export type FoundReminder = Reminder & { isPast: boolean };
export type Found = {
  /** Reči koje se ističu u rezultatima. */
  words: string[];
  tasks: Group<FoundItem>;
  reminders: Group<FoundReminder>;
  habits: Group<FoundRow>;
  chats: Group<FoundRow & { day: Day }>;
  memories: Group<FoundRow>;
  areas: Group<Area>;
  places: Place[];
  /** Upisan je naziv strane ili opcije, pa ona ide na vrh. */
  isPlaceFirst: boolean;
};

const none = <T,>(): Group<T> => ({ list: [], isClose: false });

/** Tačni pogoci, a kad ih nema, slični. */
function pick<T>(all: T[], textOf: (one: T) => string, words: string[]): Group<T> {
  const exact = all.filter((one) => hasWords(textOf(one), words));
  if (exact.length > 0) return { list: exact, isClose: false };
  const close = all.filter((one) => isCloseTo(textOf(one), words));
  return { list: close, isClose: close.length > 0 };
}

async function findTasks(user: User, query: string, filters: SearchFilters, today: Day, words: string[]): Promise<Group<FoundItem>> {
  const exact = await searchItems(user, query, filters, today);
  if (exact.length > 0 || words.length === 0) return { list: exact, isClose: false };
  const ids = await findCloseItems(user, words);
  const close = ids.length > 0 ? await searchItems(user, "", filters, today, ids) : [];
  return { list: close, isClose: close.length > 0 };
}

/** Koliko prošlih podsetnika se pretražuje. */
const PAST_REMINDERS = 500;

/** Naslov i tekst. Dok se traži svuda, samo samostalni, jer se obaveza sa podsetnikom već vidi među obavezama. */
async function findReminders(user: User, words: string[], isAll: boolean): Promise<Group<FoundReminder>> {
  const { upcoming, past } = await getReminders(user, await getNow(), false, PAST_REMINDERS);
  const wasSent = new Set(past);
  const all = firstOfSeries([...upcoming, ...past]).map((reminder) => ({ ...reminder, isPast: wasSent.has(reminder) }));
  return pick(isAll ? all.filter(({ itemId }) => !itemId) : all, ({ title, note }) => `${title} ${note}`, words);
}

async function findHabits(user: User, today: Day, words: string[]): Promise<Group<FoundRow>> {
  const [habits, archived] = await Promise.all([getHabits(user, today, today), getArchivedHabits(user)]);
  return pick(
    [
      ...habits.map((habit) => ({
        key: habit.id, title: habit.name, about: [describeSchedule(habit), habit.areaName].filter(Boolean).join(" · "),
        href: `/navike#${habitTarget(habit.id)}`,
      })),
      ...archived.map(({ id, name }) => ({ key: id, title: name, about: "Arhivirana", href: "/navike#arhivirane-navike" })),
    ],
    ({ title, about }) => `${title} ${about}`,
    words,
  );
}

async function findInChats(user: User, words: string[]): Promise<Found["chats"]> {
  const found = await findChats(user, words);
  if (found.length > 0) {
    const list = found.map(({ messageId, author, content, ...chat }) => {
      const params = new URLSearchParams({ chat: chat.id });
      if (messageId && words.length > 0) {
        params.set("poruka", messageId);
        params.set("rec", words[0]);
      }
      const text = content === null ? "" : `${author === null ? "Rajka" : author === user.name ? "Ti" : author}: ${snippet(withoutVisuals(content), words)}`;
      return { key: chat.id, title: chatName(chat), about: text, day: chat.day, href: `/agent?${params}` };
    });
    return { list, isClose: false };
  }
  const saved = (await getChats(user)).filter(({ isIncognito }) => !isIncognito);
  const close = saved.filter((chat) => isCloseTo(chatName(chat), words));
  return { list: close.map((chat) => ({ key: chat.id, title: chatName(chat), about: "", day: chat.day, href: `/agent?chat=${chat.id}` })), isClose: close.length > 0 };
}

/** Ono što Rajka zna o korisniku: šta je sama zapamtila, šta je on napisao i njegova pravila. */
async function findMemories(user: User, words: string[]): Promise<Group<FoundRow>> {
  const [memories, { about, rules }] = await Promise.all([getMemories(user), getRajkaSettings(user)]);
  const page = "/podesavanja/rajka";
  return pick(
    [
      ...memories.map(({ id, content }) => ({ key: id, title: content, about: "Rajka je zapamtila", href: `${page}#zapamceno` })),
      ...(about ? [{ key: "about", title: snippet(about, words), about: "Šta zna o meni", href: `${page}#sta-zna`, all: about }] : []),
      ...rules.split("\n").filter((rule) => rule.trim()).map((rule, index) => ({ key: `rule-${index}`, title: rule.trim(), about: "Moja pravila", href: `${page}#pravila` })),
    ],
    (row) => ("all" in row ? row.all : row.title),
    words,
  );
}

/** `query` je prazan kad je izabran samo deo aplikacije; tada se vidi sve iz njega. */
export async function searchApp(user: User, query: string, where: Where, filters: SearchFilters, today: Day): Promise<Found> {
  const words = wordsOf(query);
  const isAll = where === "";
  const [tasks, reminders, habits, chats, memories, areas] = await Promise.all([
    isAll || where === "obaveze" ? findTasks(user, query, filters, today, words) : none<FoundItem>(),
    isAll || where === "podsetnici" ? findReminders(user, words, isAll) : none<FoundReminder>(),
    isAll || where === "navike" ? findHabits(user, today, words) : none<FoundRow>(),
    isAll || where === "rajka" ? findInChats(user, words) : none<FoundRow & { day: Day }>(),
    isAll || where === "rajka" ? findMemories(user, words) : none<FoundRow>(),
    // Oblast je prečica do svojih obaveza, pa uz filtere ne treba.
    isAll || (where === "obaveze" && words.length > 0 && countFilters(filters) === 0) ? getAreas(user).then((all) => pick(all, ({ name }) => name, words)) : none<Area>(),
  ]);
  const { places, isExact } = isAll || where === "strane" ? findPlaces(words, user.isAdmin, await getHasChannels()) : { places: [], isExact: false };
  return { words, tasks, reminders, habits, chats, memories, areas, places, isPlaceFirst: isExact };
}
