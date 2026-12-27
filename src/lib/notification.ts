import { addMinutes, dayOf, nameDate, timeOf, type LocalTime } from "./reminder.ts";

/** Koliko najviše podsetnik sme da zakasni, npr. kad je server bio ugašen. Posle toga se ne šalje. */
export const MAX_LATE_MINUTES = 60;
/** Manje kašnjenje se ne pominje. */
const NOTICED_MINUTES = 5;
/** Ceo sadržaj mora da stane u 4 KB. */
const MAX_BODY = 300;

export const earliestToSend = (now: LocalTime): LocalTime => addMinutes(now, -MAX_LATE_MINUTES);

/** Ono što stiže u `public/sw.js`. */
export type PushMessage = {
  title: string;
  body: string;
  /** Strana koja se otvara dodirom. */
  url: string;
  /** Isto obaveštenje, poslato dvaput zbog prekida veze, vidi se jednom. */
  tag: string;
};

export type DueReminder = {
  id: string;
  title: string;
  note: string;
  remindAt: LocalTime;
  itemId: string | null;
  kind: "task" | "decision" | null;
  dueDate: string | null;
  dueTime: string | null;
};

function describeItem({ kind, dueDate, dueTime }: DueReminder, now: LocalTime): string {
  const name = kind === "decision" ? "Odluka" : "Obaveza";
  if (!dueDate) return `${name} bez datuma`;
  return `${name}: ${nameDate(dueDate, dayOf(now))}${dueTime ? ` u ${dueTime}` : ""}`;
}

export function toPushMessage(reminder: DueReminder, now: LocalTime): PushMessage {
  const { id, title, note, remindAt, itemId } = reminder;
  const late = remindAt < addMinutes(now, -NOTICED_MINUTES) ? `Kasni, bilo je za ${timeOf(remindAt)}.` : "";
  const text = itemId ? describeItem(reminder, now) : note;
  const body = [late, text].filter(Boolean).join(" ");
  return {
    title,
    body: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY - 1).trimEnd()}…` : body,
    url: itemId ? `/podsetnici?obaveza=${itemId}` : `/podsetnici?podsetnik=${id}`,
    tag: `${id}-${remindAt}`,
  };
}

/** Pregledač ima adresu i ključeve, a Android aplikacija samo Firebase token, u `endpoint`. */
export type PushTarget = { endpoint: string; p256dh: string; auth: string } | { endpoint: string; p256dh: null; auth: null };

// Server šalje zahtev na adresu koju je poslao pregledač, pa prihvata samo poznate servise.
const PUSH_HOSTS = [".googleapis.com", ".google.com", ".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"];

/** Prijava za obaveštenja: `PushSubscription.toJSON()` iz pregledača ili `{ token }` iz aplikacije. null kad nije ispravna. */
export function checkPushTarget(input: unknown): PushTarget | null {
  const { endpoint, keys, token } = (input ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; token?: unknown };
  if (token !== undefined) return typeof token === "string" && /^[\w:-]{100,1000}$/.test(token) ? { endpoint: token, p256dh: null, auth: null } : null;
  const { p256dh, auth } = keys ?? {};
  if (typeof endpoint !== "string" || endpoint.length > 1000 || !URL.canParse(endpoint)) return null;
  const { protocol, hostname, port, username } = new URL(endpoint);
  if (protocol !== "https:" || port || username || !PUSH_HOSTS.some((host) => hostname.endsWith(host))) return null;
  if (typeof p256dh !== "string" || !/^[\w-]{87}$/.test(p256dh) || typeof auth !== "string" || !/^[\w-]{22}$/.test(auth)) return null;
  return { endpoint, p256dh, auth };
}
