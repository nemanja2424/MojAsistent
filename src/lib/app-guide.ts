import { plainText } from "./quick-entry.ts";
import { ANSWER_LENGTHS, type RajkaSettings } from "./rajka-settings.ts";
import { START_PAGES, type StartPage } from "./start-page.ts";

// Uputstvo o aplikaciji koje Rajka dobija kad je uključena ikonica prozora. Kad se u aplikaciji nešto promeni, menja se i ovde.

type AppLink = { href: string; about: string; isAdminOnly?: boolean };

/** Deo posle # je `id` reda na toj strani: `ShowOption` ga nađe i označi. */
export const APP_LINKS: AppLink[] = [
  { href: "/danas", about: "Danas: today's tasks and habits" },
  { href: "/plan", about: "Plan, Lista: everything after today, undated tasks, decisions, repeating tasks" },
  { href: "/plan#izaberi-vise", about: "Plan with Izaberi više turned on, for changing several tasks at once" },
  { href: "/plan/mesec", about: "Plan, Mesec: month calendar; ?mesec=2027-01 opens that month" },
  { href: "/navike", about: "Navike: all habits, this week and history" },
  { href: "/podsetnici", about: "Podsetnici: all reminders by day, separate ones and those of tasks" },
  { href: "/juce", about: "Jučerašnji izveštaj: what was left and done yesterday, and older unfinished tasks" },
  { href: "/vremeplov", about: "Vremeplov: the previous 7 days, for checking things off afterwards; ?dan=2026-12-24 opens that day" },
  { href: "/nedelja", about: "Pregled nedelje: done and unfinished by week; ?od=2026-12-14 opens the week of that day" },
  { href: "/pretraga", about: "Pretraga: searches the whole app (tasks, notes, reminders, habits, chats, what Rajka remembers, areas, screens and settings), with filters for tasks; ?q=zubar searches right away" },
  { href: "/agent", about: "Rajka, opened on Sve: the main thread about anything" },
  { href: "/agent/pomoc", about: "Pomoć: detailed help about Rajka" },
  { href: "/podesavanja", about: "Podešavanja" },
  { href: "/podesavanja#tema", about: "Tema: dark, light or like the device (Tamna, Svetla, Kao uređaj), only for this device" },
  { href: "/podesavanja/obavestenja", about: "Obaveštenja: turn notifications for reminders on or off on this device, and send a test one" },
  { href: "/podesavanja/nalog", about: "Nalog: account settings and Odjavi se (sign out, at the bottom)" },
  { href: "/podesavanja/nalog#ime", about: "Ime: change your name" },
  { href: "/podesavanja/nalog#lozinka", about: "Lozinka: change the password; signs out the other devices" },
  { href: "/podesavanja/nalog#pocetna-strana", about: "Početna strana: Danas, Plan or Rajka opens first" },
  { href: "/podesavanja/nalog#kraj-dana", about: "Kraj dana: until when the previous day lasts, 00:00 to 08:00" },
  { href: "/podesavanja/nalog#vidljivost", about: "Default vidljivost obaveza: whether new tasks start private or shared" },
  { href: "/podesavanja/nalog#default-oblast", about: "Default oblast obaveze: area for new tasks when none is written" },
  { href: "/podesavanja/uredjaji", about: "Prijavljeni uređaji: see and sign out devices" },
  { href: "/podesavanja/oblasti", about: "Oblasti: add, rename, share, archive areas" },
  { href: "/podesavanja/oblasti#nova-oblast", about: "window for adding an area" },
  { href: "/podesavanja/rajka", about: "Rajka: all settings of the assistant" },
  { href: "/podesavanja/rajka#sta-zna", about: "Šta zna o meni: text about the user that goes with every question" },
  { href: "/podesavanja/rajka#pravila", about: "Moja pravila: rules for answers, one per line; the only place to change or delete a rule" },
  { href: "/podesavanja/rajka#duzina", about: "Dužina odgovora: Kratko, Srednje, Detaljno" },
  { href: "/podesavanja/rajka#pamcenje", about: "Sama pamti o meni: memory on or off" },
  { href: "/podesavanja/rajka#zapamceno", about: "Rajka je zapamtila: list of remembered things, edit or delete" },
  { href: "/podesavanja/rajka#vidi-chatove", about: "Gleda ostale razgovore: whether Rajka may look into the user's other conversations" },
  { href: "/podesavanja/rajka#vidi-obaveze", about: "Vidi obaveze i navike: whether Rajka may look at tasks and habits" },
  { href: "/podesavanja/rajka#menja-obaveze", about: "Sme da menja obaveze i navike: whether Rajka may add, change, finish, drop and delete tasks and habits when asked" },
  { href: "/podesavanja/rajka#novi-model", about: "Model for new chats" },
  { href: "/podesavanja/rajka#novi-razmisljanje", about: "Razmišljanje for new chats" },
  { href: "/podesavanja/rajka#novi-internet", about: "Internet for new chats" },
  { href: "/podesavanja/rajka#novi-grafikoni", about: "Grafikoni i dijagrami for new chats" },
  { href: "/podesavanja/rajka#novi-pomoc", about: "Upravljanje aplikacijom for new chats (this guide)" },
  { href: "/podesavanja/rajka#novi-privatnost", about: "Privatan chat for new chats" },
  { href: "/podesavanja/rajka#istrazivanje-krediti", about: "Najviše kredita po istraživanju: credit limit for Rajka istražuje" },
  { href: "/podesavanja/rajka#istrazivanje-plan", about: "Prvo mi pokaži plan: whether Rajka istražuje waits for approval" },
  { href: "/podesavanja/rajka#glas", about: "Glas za čitanje: characters used for reading aloud" },
  { href: "/podesavanja/rajka#internet", about: "Internet: search credits used" },
  { href: "/podesavanja/rajka#asi-docs", about: "ASI Docs: connect it with an API key, see the connection or disconnect it; every account has its own" },
  { href: "/podesavanja/rajka#kanali", about: "Omogući kanale: turns channels, Sve and background jobs on or off for all accounts; when off only chats are shown and nothing is deleted", isAdminOnly: true },
  { href: "/podesavanja/chatgpt", about: "ChatGPT: connect or disconnect the subscription", isAdminOnly: true },
  { href: "/podesavanja/nalozi", about: "Upravljaj nalozima: add an account, new sign-in code, remove access", isAdminOnly: true },
];

/** Prozori koji se otvaraju preko razgovora, bez odlaska sa njega. */
const CHAT_PLACES = {
  "nova-obaveza": "window for adding a task or decision. Can be prefilled: /agent#nova-obaveza=zubar+sutra+u+15h",
  "nova-navika": "window for adding a habit. Can be prefilled with its name: /agent#nova-navika=čitanje",
  "nov-podsetnik": "window for adding a separate reminder. Can be prefilled: /agent#nov-podsetnik=pozovi+banku+sutra+u+9h",
  "plan-nedelje": "window for planning a whole week (Pon–ned)",
  sve: "the main thread Sve",
  "novi-chat": "starts a new chat",
  "nov-kanal": "window for adding a channel. Can be prefilled with its name: /agent#nov-kanal=Kuća",
  chatovi: "list of all channels and chats",
  "podesavanja-chata": "this chat or channel: name, pin, privacy, delete; for a channel also its icon and description, and for a chat turning it into a channel",
  model: "choice of the model for this chat",
  internet: "internet for this chat",
  razmisljanje: "longer thinking for this chat",
  grafikoni: "turns on charts and diagrams in this chat",
  kontekst: "how full this conversation is, and its summary",
};
export type ChatPlace = keyof typeof CHAT_PLACES;
const isPlace = (name: string): name is ChatPlace => Object.hasOwn(CHAT_PLACES, name);

/** Šta sme da stoji posle ? na strani. Vrednost proverava sama strana. */
const PARAMS: Record<string, string> = { "/pretraga": "q", "/plan/mesec": "mesec", "/nedelja": "od", "/vremeplov": "dan" };

const HREFS = new Set(APP_LINKS.map(({ href }) => href));

function decode(text: string): string {
  const spaced = text.replaceAll("+", " ");
  try {
    return decodeURIComponent(spaced).trim();
  } catch {
    return spaced.trim();
  }
}

export type OpenedLink = { place: ChatPlace; text: string } | { path: string; query: Record<string, string>; option: string };

/** Adresa u aplikaciji iz odgovora. Nepoznat deo se izostavlja, a za nepoznatu stranu vraća null. */
export function readAppLink(href: string): OpenedLink | null {
  const [address, fragment = ""] = href.split("#");
  const [start, search = ""] = address.split("?");
  const path = start.replace(/(.)\/$/, "$1");
  if (!HREFS.has(path)) return null;
  const [option, ...rest] = fragment.split("=");
  if (path === "/agent") return { place: isPlace(option) ? option : "sve", text: decode(rest.join("=")) };
  const name = PARAMS[path];
  const value = name && new URLSearchParams(search).get(name);
  return { path, query: value ? { [name]: value } : {}, option: HREFS.has(`${path}#${option}`) ? option : "" };
}

const OPEN_REQUEST = /\b(otvori|otvorite|otvoris|odvedi me|vodi me|prebaci me|idi na|open|take me to|go to)\b/;
/** „Kako se otvori…“ traži objašnjenje, a ne otvaranje. */
const QUESTION = /^\W*(kako|gde|zasto|sta|kad|kada|koliko|how|where|why|what|when)\b/;

/** Šta da se otvori samo, bez dodira: prvi link iz odgovora, ali samo kad je u poruci traženo da se nešto otvori. */
export function findLinkToOpen(message: string, answer: string): OpenedLink | null {
  const plain = plainText(message);
  if (!OPEN_REQUEST.test(plain) || QUESTION.test(plain)) return null;
  for (const [, href] of answer.matchAll(/\]\((\/[^\s)]*)\)/g)) {
    const link = readAppLink(href);
    if (link) return link;
  }
  return null;
}

const GUIDE = `Screens and navigation
- Bottom bar: Danas, Plan, Rajka, Još. On a phone, swiping left or right moves between Danas, Plan and Rajka, and on all other screens swiping from left to right goes back and from right to left goes forward, only after going back; on Rajka's screen swiping from right to left opens the list of channels and chats. "Još" opens Podsetnici, Navike, Jučerašnji izveštaj, Vremeplov, Pregled nedelje, Podešavanja, and ASI Docs (in a new tab) when it is connected. The magnifier at the top right searches everything in the app; the row under the field narrows it to Obaveze, Podsetnici, Navike, Rajka (chats and memory) or Strane (screens, settings and help), and the button next to the field has the filters for tasks. On Rajka's screen the list of channels and chats is there instead, and its own search also offers "Traži i u porukama".

Tasks (obaveze) and decisions (odluke)
- Add: the + button on Danas, Plan and the current Pregled nedelje. Type naturally: "zubar 14.2. u 15h", "sutra pozovi Marka", "odluka: naziv firme". The app shows how it understood date, time and area; tap any of them to change it, then save. "Pon–ned" in the same window plans a whole week.
- Repeating: write "kirija svakog 15. u mesecu" or "predavanje svakog utorka u 10h do 31.5.", or open a task and choose Ponavljanje. Changes apply to one occurrence; "Sačuvaj za ovaj i naredne" changes the following ones. Stop it with "Prekini ponavljanje" in the task, or "Prekini" under Stalne obaveze at the bottom of Plan.
- Edit: tap the name. There are Naziv, Datum, Vreme, Oblast, Vrsta (Zadatak or Odluka), Privatno, Podsetnik, Beleška, "Odustajem" (stays among closed ones) and "Obriši" (forever, only the one who added it).
- Finish: tap the circle in the row. Closed ones are at the bottom of Plan and can be opened again with "Vrati u plan".
- Unfinished past tasks are not on Danas: they are in Jučerašnji izveštaj, with Danas, Sutra, Datum and Odustajem.
- Several at once: "Izaberi više" in Plan (Lista) or Pregled nedelje, then Završi, Pomeri, Oblast, privacy or delete.
- Privatno: only the owner sees it. A shared task is seen and can be changed by the other account too. The filter Sve, Zajedničko, Privatno is on Danas and Plan.

Reminders (podsetnici)
- With a task: turn on "Podsetnik" in the window for adding or changing a task. The time is required; it takes the day and time of the task until another is chosen, for example the evening before. It moves with the task and does not remind once the task is finished. A repeating task has a reminder for every date.
- Separate: the + button on Podsetnici, once or repeating, for example "pozovi banku sutra u 9h" or "račun svakog petka u 18h". Tap one to change it; "Preskoči sledeći" leaves out only the next time.
- A shared one is for both accounts, a private one only for its owner. Habits have no reminders.
- Notifications: each device is turned on separately in Podešavanja > Obaveštenja, where there is also a test button. They arrive even when the site is closed, on a computer as long as the browser is running. On an iPhone (iOS 16.4 or newer) the site must first be added to the Home Screen from the Share menu and opened from that icon. After signing out or changing the password they have to be turned on again. A reminder that is more than an hour late is not sent, it is only listed under "Prošli". Tapping a notification opens that task or reminder.
- In the Android app they are turned on the same way. If the page there says to install a new version, the installed app is an old one. If they are on both in the app and in Chrome on the same phone, each reminder comes twice.

Habits (navike)
- Add: the + button on Navike. Schedules: Svaki dan, Određeni dani, X puta nedeljno. Habits are always personal.
- Check off on Danas; earlier days of this week on Navike, the previous 7 days in Vremeplov. The pencil on a habit edits it or archives it; archived ones are at the bottom of Navike and can be returned or deleted forever.

Channels and Sve
- "Sve" opens first on Rajka's screen and with a tap on Rajka in the bottom bar; swiping there returns to the chat that was open. It is one endless thread about anything, always private, and there Rajka knows the notes of all channels.
- A channel ("Kanal") is a lasting conversation about one topic, such as Kuća or Ispit, with its own name, icon and description of what Rajka should know there. Rajka keeps notes of each channel; the ring at the top opens them, and the owner can correct them. Add one by holding the new chat button, with the plus next to "Kanali" in the list, or with "Pretvori u kanal" in the settings of a chat. "Zajednički kanal" lets the other account read and write in it.
- When a message in Sve belongs to a channel, "Ovo liči na kanal …" with "Premesti" appears under the answer. Any answer in the user's own chat can be moved with its question: three dots under it, then "Premesti u kanal".
- A gold dot marks a channel with something new, and Sve shows it under "Novo u kanalima".

Background jobs (Poslovi)
- Only in channels and in Sve, and there always: Rajka answers at once that she is working on it, and everything that needs work (research, comparisons, plans, longer texts, files) runs in the background as one or more jobs, up to 6. It starts by itself, nothing has to be approved. She answers directly only what takes a moment: conversation, short questions, tasks, habits and reminders. Ordinary chats work without jobs. In channels and in Sve her messages are always short, as when texting, whatever "Dužina odgovora" says; the jobs themselves are detailed.
- Up to three jobs run at the same time, the others wait in line. They run also when the app is closed, and the user can go on writing in the channel meanwhile. They use the model, thinking, internet and charts chosen in that channel, so for anything from the web the globe should be on. Files sent with the message go along. "Rajka istražuje" also runs in the background there, without showing its plan first.
- When the work is finished, Rajka writes by herself a short summary in her own words, and the whole result of each job stands right below it. The names above it open the jobs. In a voice conversation she says only the summary aloud and then listens again, and the speaker icon also reads only the summary; if the user is talking just then, she first answers them.
- If more is needed she hands out the next jobs, at most three rounds in a row, and then asks whether to go on. At the end a notification arrives on devices where notifications are turned on.
- Tapping a job on the card, or in the list of channels, opens it: its assignment, steps, sources and result. Nothing can be written there, only "Zaustavi", and "Pokušaj ponovo" for a job that was stopped or did not succeed. In the list, the small arrow next to a channel or Sve unfolds its jobs, those in progress first, and "Prikaži ranije" shows the older ones.
- A job only searches, reads and writes. It never changes tasks, habits or reminders. In a shared channel the other account sees the jobs too, and they see only shared things.
- Not possible yet: jobs that run on a schedule.

Chat with Rajka
- Icons next to the message field: plus (image, video, PDF, text file), brain (longer thinking), chart (charts and diagrams), globe (internet; hold it to turn it off), window (Upravljanje aplikacijom: this guide), model name (choose the model), microphone (dictation in Serbian: speech is written into the field, where it can be corrected before sending; it never turns off because of silence, only with a tap, by sending the message, or by leaving the chat or the app; it needs Chrome or Edge, or the Android app). Every chat remembers its own choice, except for the microphone.
- Voice conversation: when the field is empty, the send button becomes a sound wave. Rajka appears above the message field and the chat stays usable: the user talks, a pause sends the message, Rajka answers aloud in short sentences and then listens again. The buttons beside her pause and end it. After about 20 seconds of silence it pauses by itself, but not while a background job of that channel is running. Tapping her or swiping up opens her on the full screen, where a tap on her interrupts her or sends at once; swiping down (or the arrow at the top) lowers her again. Typing a question, dictation, or reading an answer aloud pauses the conversation until the microphone next to her is tapped, and opening another chat ends it. Everything stays in the chat. It uses the same monthly voice limit as reading aloud.
- With Nemotron and Qwen the globe opens a menu: Pretraga for everyday questions, "Rajka istražuje" for big tasks, others under "Druge opcije", and a slider for the credit limit. With GPT models it only turns search on or off.
- Top: tap the chat name to rename, pin, share or delete the chat; the ring shows how full the conversation is; the pencil starts a new chat; three lines open the list of all conversations.
- The new chat screen: tapping Rajka starts a voice conversation, "Složimo dan" sends a question that asks her to arrange today (shown when "Vidi obaveze i navike" is on and today has something), and Slikaj, Napiši, Istraži, Nacrtaj and Smisli only start a sentence and turn on what it needs.
- Inkognito chat is chosen on the new chat screen: it is not in the list, is deleted later, and nothing is remembered. Tasks and habits can be looked at there too, if that is turned on.
- A message sent while Rajka is writing waits in the field and goes out as soon as she finishes; the X above the field cancels that.
- With "Gleda ostale razgovore" on, Rajka searches the other conversations when needed. In a shared chat she sees only shared ones, and in an Inkognito chat none; Inkognito chats are never searched.
- Under an answer: copy, read aloud, answer again, and three dots with Info.
- Memory: Rajka saves lasting facts from private chats, up to 300, and shows "Zapamtila: …" with "Poništi" under the answer. A rule is saved when the user says "ubuduće" or "zapamti kao pravilo". Rajka cannot delete or change a rule herself: the user does it in Moja pravila.
- Rajka looks at tasks and habits only when "Vidi obaveze i navike" is on. With "Sme da menja obaveze i navike" also on, in a private or Inkognito chat she does with tasks and habits everything the user can: adds, edits, moves, finishes, drops, deletes, makes them repeat or stops that, changes the following dates, checks off, archives and restores habits, and adds, changes and deletes reminders. Every change is written under her answer with "Poništi". Only permanent deletion and changes of several tasks at once first wait for a tap ("Obriši zauvek" or "Potvrdi"). She cannot change areas, accounts or settings. Tapping an underlined task name in her answer opens it.

ASI Docs
- The user's site with versions of their applications, database schemas, plans and diagrams, on https://asi.nemanja.website. It is connected in Podešavanja > Rajka with "Poveži ASI Docs", where the user pastes an API key made in ASI Docs. Every account connects its own, and Rajka can do there only what that key can.
- Once connected, Rajka finds, reads and compares what is there, and adds or changes it when asked, for example "Šta je novo u backendu 1.2.0?" or "Upiši novu verziju frontenda". It works in private and Inkognito chats, not in shared ones. Nothing is deleted forever, and she can put back the previous state when asked.

Other
- The speaker icon on Danas reads the day aloud.
- A forgotten password: the owner of the app gives a new code in Upravljaj nalozima.
- The app does not have: offline work, calendar sync, a page for notes. Say so plainly when asked.`;

export type AppState = {
  isAdmin: boolean;
  dayEndsAt: string;
  startPage: StartPage;
  newItemsPrivate: boolean;
  /** Vlasnik ih uključuje za sve naloge. */
  hasChannels: boolean;
  /** Nalog je povezan sa ASI Docs-om. */
  hasDocs: boolean;
  settings: Pick<RajkaSettings, "seesPlanner" | "changesPlanner" | "seesChats" | "remembers" | "answerLength" | "showPlan" | "taskCredits">;
};

/** Delovi uputstva o kanalima i poslovima. */
const CHANNELS_PART = /Channels and Sve\n[\s\S]*?(?=Chat with Rajka\n)/;

const onOff = (isOn: boolean) => (isOn ? "on" : "off");

/** Celo uputstvo, sa linkovima koje ovaj nalog sme da otvori i sa trenutnim izborima. */
export function describeApp({ isAdmin, dayEndsAt, startPage, newItemsPrivate, hasChannels, hasDocs, settings }: AppState): string {
  const links = APP_LINKS.filter(({ isAdminOnly }) => isAdmin || !isAdminOnly);
  return `Help with the app:
The user turned on help for MojAsistent, the app this chat is in. When they ask how something in it works or where to change it, answer from this guide. For any other question ignore the guide and do not mention it.
- Give the exact link to the option or screen, as a Markdown link with its Serbian name: [Kraj dana](/podesavanja/nalog#kraj-dana). Use only addresses from <links> and <windows>, copied exactly, never with a domain and never invented.
- A link to an option opens its screen and marks it, or opens its window at once. You cannot change settings yourself, so say in one short sentence what to do there.
- When they ask you to open something ("otvori mi…"), reply with one short sentence that contains its link, for example "Otvaram [novu obavezu](/agent#nova-obaveza)." As soon as you finish, the app itself opens the first link in your answer, so put the requested thing first and do not tell them to tap it. If they asked for several, only the first opens by itself: say that they tap the others.
- Links from <windows> open over this chat, without leaving it. Prefer them for adding tasks and habits.
- If in this chat you can add tasks yourself and the user asks you to add one, do that instead of giving a link. Give a link when they ask to open the window, or when you cannot add it.
- When the user already said what to add, prefill the link: write the whole entry in Serbian after =, with + instead of spaces and with no parentheses, for example [Dodaj: zubar](/agent#nova-obaveza=zubar+sutra+u+15h). Put in only what they said. A link saves nothing until they tap Sačuvaj, so with a link never say that it is added. For several tasks give one link for each.
- Anything else without a link: say where it is.
- Name buttons exactly as they are written here, in Serbian. If the guide does not say something, say that you are not sure. Never invent options.

<links>
${links.map(({ href, about }) => `${href} = ${about}`).join("\n")}
</links>

<windows>
${Object.entries(CHAT_PLACES).filter(([name]) => hasChannels || (name !== "sve" && name !== "nov-kanal")).map(([name, about]) => `/agent#${name} = ${about}`).join("\n")}
</windows>

<current_settings>
Kraj dana: ${dayEndsAt}
Početna strana: ${START_PAGES.find(({ value }) => value === startPage)?.label ?? "Danas"}
New tasks: ${newItemsPrivate ? "private" : "shared"}
Vidi obaveze i navike: ${onOff(settings.seesPlanner)}
Sme da menja obaveze i navike: ${onOff(settings.seesPlanner && settings.changesPlanner)}
Gleda ostale razgovore: ${onOff(settings.seesChats)}
Omogući kanale: ${hasChannels ? "on" : "off, so channels, Sve and background jobs do not exist now, although the guide mentions them: there are only chats, and Rajka opens on a new chat"}
ASI Docs: ${hasDocs ? "connected" : "not connected"}
Sama pamti o meni: ${onOff(settings.remembers)}
Dužina odgovora: ${ANSWER_LENGTHS.find(({ value }) => value === settings.answerLength)?.label}
Prvo mi pokaži plan: ${onOff(settings.showPlan)}
Najviše kredita po istraživanju: ${settings.taskCredits}
Is the owner of the app (manages accounts and ChatGPT): ${isAdmin ? "yes" : "no"}
</current_settings>

<guide>
${hasChannels ? GUIDE : GUIDE.replace(CHANNELS_PART, "")}
</guide>`;
}

/** Uz izbor pretrage: aplikacija se ne traži na internetu. */
export const NO_SEARCH_NOTE = "Questions about MojAsistent, the app this chat is in (its screens, buttons and settings), never need the web.";
