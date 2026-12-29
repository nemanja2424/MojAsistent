import { plainText } from "./quick-entry.ts";

// Strane, opcije i pomoć koje nalazi pretraga. Kad se u aplikaciji nešto doda ili preimenuje, menja se i ovde.

/** Vodi na stranu ili opciju (deo posle # nađe i označi `ShowOption`), ili otvara prozor za dodavanje. */
export type Place = {
  title: string;
  /** Gde stoji ili čemu služi. */
  about: string;
  /** Drugi nazivi pod kojima se traži. */
  words?: string;
  isAdminOnly?: boolean;
  /** Samo kad su kanali uključeni. */
  isChannel?: boolean;
} & ({ href: string; add?: undefined } | { add: "one" | "week" | "habit" | "reminder"; href?: undefined });

const ACCOUNT = "Podešavanja > Nalog";
const RAJKA = "Podešavanja > Rajka";
const NEW_CHAT = "Podešavanja > Rajka > Novi chat";
const HELP = "Pomoć";

export const PLACES: Place[] = [
  { title: "Nova obaveza", about: "Otvara dodavanje", words: "dodaj zadatak odluka upiši", add: "one" },
  { title: "Nova navika", about: "Otvara dodavanje", words: "dodaj", add: "habit" },
  { title: "Nov podsetnik", about: "Otvara dodavanje", words: "dodaj podseti alarm obaveštenje", add: "reminder" },
  { title: "Plan cele nedelje", about: "Otvara dodavanje po danima", words: "dodaj više obaveza pon ned", add: "week" },
  { title: "Danas", about: "Današnje obaveze i navike", words: "početna", href: "/danas" },
  { title: "Plan", about: "Sve što dolazi, odluke i stalne obaveze", words: "lista raspored budućnost zatvoreno", href: "/plan" },
  { title: "Kalendar", about: "Plan > Mesec", words: "mesec datum", href: "/plan/mesec" },
  { title: "Izaberi više", about: "Plan > više obaveza odjednom", words: "grupno pomeri obriši označi", href: "/plan#izaberi-vise" },
  { title: "Podsetnici", about: "Svi podsetnici, uz obaveze i samostalni", words: "podseti alarm obaveštenja notifikacije", href: "/podsetnici" },
  { title: "Navike", about: "Ova nedelja i istorija", words: "trening", href: "/navike" },
  { title: "Jučerašnji izveštaj", about: "Šta je juče završeno, a šta je ostalo", words: "juče kasni nezavršeno", href: "/juce" },
  { title: "Vremeplov", about: "Prethodnih 7 dana", words: "istorija prošlost zaboravio naknadno štikliranje", href: "/vremeplov" },
  { title: "Pregled nedelje", about: "Šta je završeno, a šta je ostalo", words: "statistika izveštaj", href: "/nedelja" },
  { title: "Rajka", about: "Razgovor sa AI asistentom", words: "agent pitaj sve", href: "/agent" },
  { title: "Novi chat", about: "Rajka", words: "nov razgovor započni inkognito", href: "/agent?nov" },
  { title: "Nov kanal", about: "Rajka", words: "novi kanal tema napravi dodaj", href: "/agent?nov=kanal", isChannel: true },
  { title: "Pomoć", about: "Šta sve Rajka ume i kako se koristi", words: "uputstvo help kako", href: "/agent/pomoc" },
  { title: "Podešavanja", about: "Nalog, obaveštenja, tema, oblasti i Rajka", words: "opcije settings", href: "/podesavanja" },
  { title: "Tema", about: "Podešavanja > tamna, svetla ili kao uređaj", words: "izgled boja svetlo tamno dark light mode", href: "/podesavanja#tema" },
  { title: "Obaveštenja", about: "Podešavanja > podsetnici na ovom uređaju", words: "notifikacije uključi isključi zvono push iphone proba", href: "/podesavanja/obavestenja" },

  { title: "Nalog", about: "Prijava, planiranje i odjava", words: "profil odjavi se odjava logout", href: "/podesavanja/nalog" },
  { title: "Ime", about: ACCOUNT, words: "promeni nadimak", href: "/podesavanja/nalog#ime" },
  { title: "Lozinka", about: ACCOUNT, words: "šifra password promeni", href: "/podesavanja/nalog#lozinka" },
  { title: "Prijavljeni uređaji", about: ACCOUNT, words: "telefon računar odjavi sesija", href: "/podesavanja/uredjaji" },
  { title: "Početna strana", about: ACCOUNT, words: "prva otvara", href: "/podesavanja/nalog#pocetna-strana" },
  { title: "Kraj dana", about: ACCOUNT, words: "ponoć vreme sat", href: "/podesavanja/nalog#kraj-dana" },
  { title: "Default vidljivost obaveza", about: ACCOUNT, words: "privatno zajedničko privatnost nove", href: "/podesavanja/nalog#vidljivost" },
  { title: "Default oblast obaveze", about: ACCOUNT, words: "nove kategorija", href: "/podesavanja/nalog#default-oblast" },
  { title: "Oblasti", about: ACCOUNT, words: "kategorije grupe arhivirane deli", href: "/podesavanja/oblasti" },
  { title: "Nova oblast", about: `${ACCOUNT} > Oblasti`, words: "dodaj kategorija", href: "/podesavanja/oblasti#nova-oblast" },
  { title: "Upravljaj nalozima", about: "Podešavanja", words: "dodaj korisnik kod pristup prijava", href: "/podesavanja/nalozi", isAdminOnly: true },

  { title: "Podešavanja Rajke", about: RAJKA, words: "opcije", href: "/podesavanja/rajka" },
  { title: "Šta zna o meni", about: RAJKA, words: "ja profil", href: "/podesavanja/rajka#sta-zna" },
  { title: "Moja pravila", about: RAJKA, words: "ubuduće uputstva odgovori", href: "/podesavanja/rajka#pravila" },
  { title: "Dužina odgovora", about: RAJKA, words: "kratko srednje detaljno", href: "/podesavanja/rajka#duzina" },
  { title: "Sama pamti o meni", about: RAJKA, words: "pamćenje memorija", href: "/podesavanja/rajka#pamcenje" },
  { title: "Rajka je zapamtila", about: RAJKA, words: "pamćenje memorija spisak zaboravi", href: "/podesavanja/rajka#zapamceno" },
  { title: "Gleda ostale razgovore", about: RAJKA, words: "pristup dozvola pamćenje pretraga chatova kanala", href: "/podesavanja/rajka#vidi-chatove" },
  { title: "Vidi obaveze i navike", about: RAJKA, words: "pristup dozvola", href: "/podesavanja/rajka#vidi-obaveze" },
  { title: "Sme da menja obaveze i navike", about: RAJKA, words: "pristup dozvola kontrola", href: "/podesavanja/rajka#menja-obaveze" },
  { title: "Model za novi chat", about: NEW_CHAT, words: "nemotron qwen gpt terra sol astra luna", href: "/podesavanja/rajka#novi-model" },
  { title: "Razmišljanje", about: NEW_CHAT, words: "mozak nivo", href: "/podesavanja/rajka#novi-razmisljanje" },
  { title: "Internet za novi chat", about: NEW_CHAT, words: "globus", href: "/podesavanja/rajka#novi-internet" },
  { title: "Grafikoni i dijagrami", about: NEW_CHAT, words: "crtanje", href: "/podesavanja/rajka#novi-grafikoni" },
  { title: "Upravljanje aplikacijom", about: NEW_CHAT, words: "prozor uputstvo", href: "/podesavanja/rajka#novi-pomoc" },
  { title: "Privatan chat", about: NEW_CHAT, words: "privatnost zajednički", href: "/podesavanja/rajka#novi-privatnost" },
  { title: "Najviše kredita po istraživanju", about: `${RAJKA} > Rajka istražuje`, words: "granica limit", href: "/podesavanja/rajka#istrazivanje-krediti" },
  { title: "Prvo mi pokaži plan", about: `${RAJKA} > Rajka istražuje`, words: "istraživanje odobrenje", href: "/podesavanja/rajka#istrazivanje-plan" },
  { title: "Glas za čitanje", about: RAJKA, words: "zvučnik naglas potrošnja znakovi google", href: "/podesavanja/rajka#glas" },
  { title: "Potrošnja interneta", about: RAJKA, words: "krediti tavily pretraga", href: "/podesavanja/rajka#internet" },
  { title: "ASI Docs", about: `${RAJKA} > poveži ključem`, words: "poveži api ključ mcp verzije aplikacija dijagrami planovi dokumenti baza", href: "/podesavanja/rajka#asi-docs" },
  { title: "Omogući kanale", about: RAJKA, words: "kanal uključi isključi sve poslovi samo chatovi", href: "/podesavanja/rajka#kanali", isAdminOnly: true },
  { title: "ChatGPT", about: "Podešavanja", words: "pretplata poveži openai gpt", href: "/podesavanja/chatgpt", isAdminOnly: true },

  { title: "Kanali i „Sve“", about: HELP, words: "kanal tema beleške premesti zajednički duet", href: "/agent/pomoc#pomoc-kanali", isChannel: true },
  { title: "Poslovi", about: HELP, words: "posao pozadina podeli zadaci delegiraj istovremeno paralelno", href: "/agent/pomoc#pomoc-poslovi", isChannel: true },
  { title: "Razgovor sa Rajkom", about: HELP, words: "novi chat lista ime inkognito privatnost", href: "/agent/pomoc#pomoc-razgovor" },
  { title: "Dugmad uz polje za pisanje", about: HELP, words: "ikonice plus mozak globus grafikon prozor mikrofon diktiranje govor razgovor glasom", href: "/agent/pomoc#pomoc-dugmad" },
  { title: "Modeli", about: HELP, words: "koji izabrati nemotron qwen gpt terra sol astra luna", href: "/agent/pomoc#pomoc-modeli" },
  { title: "Internet u chatu", about: HELP, words: "globus link krediti tavily", href: "/agent/pomoc#pomoc-internet" },
  { title: "Rajka istražuje", about: HELP, words: "istraživanje veliki posao plan krediti", href: "/agent/pomoc#pomoc-istrazuje" },
  { title: "Kako Rajka menja obaveze i navike", about: HELP, words: "dodaj pomeri otkaži briše poništi potvrdi izmena", href: "/agent/pomoc#pomoc-izmene" },
  { title: "Rajka i ASI Docs", about: HELP, words: "verzije aplikacija dijagrami planovi dokumenti baza ključ", href: "/agent/pomoc#pomoc-asi-docs" },
  { title: "Kako Rajka upravlja aplikacijom", about: HELP, words: "otvori mi prozor", href: "/agent/pomoc#pomoc-upravljanje" },
  { title: "Šta Rajka može da nacrta", about: HELP, words: "grafikoni dijagrami swot tabela", href: "/agent/pomoc#pomoc-grafikoni" },
  { title: "Fajlovi", about: HELP, words: "slike video pdf word excel prilog", href: "/agent/pomoc#pomoc-fajlovi" },
  { title: "Dugmad ispod odgovora", about: HELP, words: "kopiraj zvučnik info izvori", href: "/agent/pomoc#pomoc-odgovor" },
  { title: "Krug na vrhu chata", about: HELP, words: "pamćenje sažetak kontekst tokeni", href: "/agent/pomoc#pomoc-krug" },
  { title: "Šta znači koje podešavanje Rajke", about: HELP, words: "pamti pravila dužina", href: "/agent/pomoc#pomoc-podesavanja" },
  { title: "Pokreti prstom", about: HELP, words: "povuci levo desno zadrži gest swipe", href: "/agent/pomoc#pomoc-pokreti" },
  { title: "Privatnost i granice", about: HELP, words: "podaci nvidia openai google bezbednost", href: "/agent/pomoc#pomoc-privatnost" },
];

const tokens = (text: string) => plainText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Reč je početak neke reči u tekstu. Dužoj se ne gleda poslednje slovo, zbog padeža: „lozinku“ nalazi „lozinka“. */
function startsAll(text: string, words: string[]): boolean {
  const others = tokens(text);
  return words.every((word) => {
    const start = word.length >= 5 ? word.slice(0, -1) : word;
    return others.some((other) => other.startsWith(start));
  });
}

/**
 * Strane i opcije za ove reči: prvo one čiji naziv tako počinje, pa ostale po nazivu, pa po drugim nazivima. Bez reči vraća sve.
 * `isExact` kaže da prva počinje baš onim što je upisano, pa zaslužuje vrh rezultata.
 */
export function findPlaces(words: string[], isAdmin: boolean, hasChannels: boolean): { places: Place[]; isExact: boolean } {
  const allowed = PLACES.filter(({ isAdminOnly, isChannel }) => (isAdmin || !isAdminOnly) && (hasChannels || !isChannel));
  if (words.length === 0) return { places: allowed, isExact: false };
  const query = words.join(" ");
  const start = query.length >= 5 ? query.slice(0, -1) : query;
  const rank = ({ title, about, words: other = "" }: Place) => {
    if (plainText(title).startsWith(start)) return 0;
    if (startsAll(title, words)) return 1;
    return startsAll(`${title} ${about} ${other}`, words) ? 2 : 3;
  };
  const ranked = allowed.map((place) => ({ place, rank: rank(place) })).filter((found) => found.rank < 3).sort((a, b) => a.rank - b.rank);
  return { places: ranked.map(({ place }) => place), isExact: ranked[0]?.rank === 0 };
}
