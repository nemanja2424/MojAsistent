import type { Day, Time } from "./day";
import type { RepeatRule } from "./repeat";
import type { AnswerInfo } from "./answer-info";
import type { ChangeNote } from "./change-tools";
import type { MemoryChange } from "./memory-rules";
import type { ShownRef } from "./planner-refs";
import type { LocalTime, ReminderChoice } from "./reminder";
import type { Source } from "./sources";
import type { ChatKind } from "./talk-text";

export type Area = {
  id: string;
  name: string;
  archived: boolean;
  /** Privatnu oblast vidi samo vlasnik, a ostale su zajedničke. */
  isPrivate: boolean;
};

export type Account = { id: string; name: string; isAdmin: boolean; hasPassword: boolean; hasInvite: boolean };

export type ItemKind = "task" | "decision";
export type ItemStatus = "open" | "done" | "dropped";

export type ItemInput = {
  kind: ItemKind;
  title: string;
  note: string;
  areaId: string | null;
  /** Uvek stvarni kalendarski datum. */
  dueDate: Day | null;
  dueTime: Time | null;
  endTime: Time | null;
  /** Vidi je samo onaj ko ju je dodao. */
  isPrivate: boolean;
  reminder: ReminderChoice | null;
};

export type Item = Omit<ItemInput, "reminder"> & {
  remindAt: LocalTime | null;
  id: string;
  status: ItemStatus;
  areaName: string | null;
  ownerId: string;
  ownerName: string;
  closedById: string | null;
  closedByName: string | null;
  /** Popunjeno samo za termin obaveze koja se ponavlja. */
  series: (RepeatRule & { id: string }) | null;
  occurrenceDate: Day | null;
};

/** Samostalan podsetnik, bez obaveze. */
export type ReminderInput = {
  title: string;
  /** Tekst obaveštenja, nije obavezan. */
  note: string;
  /** Kod ponavljanja dan od kog počinje. */
  day: Day | null;
  time: Time | null;
  repeat: RepeatRule | null;
  /** Zajednički stiže svima. */
  isPrivate: boolean;
};

export type Reminder = Pick<ReminderInput, "title" | "note" | "repeat" | "isPrivate"> & {
  id: string;
  /** Kod ponavljanja sledeći put. */
  remindAt: LocalTime;
  ownerId: string;
  ownerName: string;
  /** Prazno kad je samostalan. */
  itemId: string | null;
  /** Popunjeno kad je uz termin stalne obaveze. */
  seriesId: string | null;
};

/** Obaveza koja se stalno ponavlja. */
export type Series = RepeatRule & {
  id: string;
  title: string;
  time: Time | null;
  isPrivate: boolean;
  ownerId: string;
  ownerName: string;
  areaId: string | null;
  areaName: string | null;
};

/** Ranije upisana obaveza koja može da se doda jednim dodirom. */
export type Suggestion = Pick<ItemInput, "title" | "kind" | "areaId" | "dueTime" | "endTime" | "isPrivate">;

export type HabitSchedule = "daily" | "weekdays" | "weekly_count";

export type HabitInput = {
  name: string;
  areaId: string | null;
  schedule: HabitSchedule;
  /** 1 = ponedeljak ... 7 = nedelja; samo za "weekdays" */
  weekdays: number[] | null;
  /** Samo za "weekly_count" */
  weeklyTarget: number | null;
};

export type Habit = HabitInput & {
  id: string;
  areaName: string | null;
  startedOn: Day;
  /** Dani u poslednjih pola godine kad je navika urađena. */
  days: Day[];
};

/** Razgovor sa Rajkom. */
export type Chat = {
  id: string;
  kind: ChatKind;
  /** Samo u kanalu: ikonica (`CHANNEL_ICONS`) i šta Rajka u njemu treba da zna. */
  icon: string;
  purpose: string;
  /** Kanal u kome ima nečega što ovaj nalog još nije video. */
  isUnread: boolean;
  /** Poslednja poruka u jednom redu, sa imenom onoga ko ju je napisao. */
  preview: string;
  /** Vreme poslednje poruke, u sekundama. */
  updatedAt: number;
  /** Prazno dok ga AI ili vlasnik ne imenuje. */
  title: string;
  /** Početak prvog pitanja. */
  excerpt: string;
  isPrivate: boolean;
  isPinned: boolean;
  /** Nije u listi i briše se kad se napusti, osim ako se sačuva. */
  isIncognito: boolean;
  isAnswering: boolean;
  ownerId: string;
  ownerName: string;
  /** Dan poslednje poruke. */
  day: Day;
  /** Izabrani model; prazno u starom chatu dok se u njemu ne izabere ili ne pošalje pitanje. */
  model: string;
  effort: string;
  think: boolean;
  /** Internet, granica kredita i prikazi (`readOptions`). null u starom chatu dok se u njemu nešto ne izabere. */
  options: unknown;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Prazno kod Rajkinih odgovora. */
  authorId: string | null;
  authorName: string | null;
  /** Odgovor je zaustavljen ili prekinut. */
  isPartial: boolean;
  /** Podela posle koje je Rajka ovo napisala sama, kad su njeni poslovi završeni. null za običan odgovor. */
  jobGroupId: string | null;
  /** Celi rezultati tih poslova. Tekst poruke je samo njihov sažetak. */
  results: { id: string; title: string; text: string }[];
  /** Kanal u koji ovaj odgovor iz „Sve“ može da se premesti, dok se ne odbije. */
  fits: { id: string; name: string } | null;
  files: ChatFile[];
  /** Strane sa interneta iz kojih je odgovor. */
  sources: Source[];
  /** Prazno kod pitanja i starijih odgovora. */
  info: AnswerInfo | null;
  /** Obaveze i navike koje je Rajka našla za ovaj odgovor, a ovaj nalog sme da ih otvori. */
  refs: ShownRef[];
  /** Šta je Rajka posle ovog odgovora zapamtila o ovom nalogu. */
  memory: MemoryChange[];
  /** Šta je Rajka promenila u obavezama i navikama. Stoji uz odgovor, a uz pitanje samo kad odgovora nema. */
  changes: ChangeNote[];
  createdAt: Date;
};

/** Čuva se samo ono što se šalje modelu: umanjena slika ili video, strane PDF-a, ili tekst. */
export type ChatFile = { id: string; name: string; kind: "image" | "text" | "pdf" | "video" };

/** Šta Rajka drži pred sobom u jednom chatu. */
export type ChatMemory = {
  /** Popunjenost posle poslednjeg odgovora. */
  tokens: number;
  /** Prazno dok ništa nije sažeto. */
  summary: string;
  /** Poslednja poruka koju pokriva sažetak. */
  until: string;
};

/** Rezultat akcije. Bez `error` je uspešna. `code` je kod za prijavu novog naloga. */
export type ActionResult = { error?: string; code?: string };
