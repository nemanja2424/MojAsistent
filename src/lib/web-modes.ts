// Načini na koje NVIDIA modeli koriste internet, preko Tavily-ja. Sva ograničenja po pitanju su ovde.

/** Najviše po jednom pitanju. */
export const WEB_LIMITS = { searches: 3, resultsPerSearch: 6, links: 5, mapPages: 30, crawlPages: 10 };

// Cene su po cenovniku Tavily-ja.
export const mapCredits = (pages: number) => Math.ceil(pages / 10);
/** Traženje strana po pitanju je 2 kredita za 10, a čitanje 1 za 5. */
export const crawlCredits = (pages: number) => 2 * Math.ceil(pages / 10) + Math.ceil(pages / 5);

/** Najviše kredita po pozivu. */
export const WEB_CREDITS = {
  search: 1,
  advanced: 2,
  extract: Math.ceil(WEB_LIMITS.links / 5),
  map: mapCredits(WEB_LIMITS.mapPages),
  crawl: crawlCredits(WEB_LIMITS.crawlPages),
  research: 110,
  deep: 250,
};
/** Izveštaj nema tačnu cenu unapred, samo raspon. */
const LEAST_RESEARCH = { research: 4, deep: 15 };

/** Podeoci klizača, gušći kod malih vrednosti. Poslednji je najviše što jedno pitanje može da potroši. */
export const CREDIT_CAPS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 75, WEB_CREDITS.research, 150, 200, WEB_CREDITS.deep];
export const MAX_CREDIT_CAP = CREDIT_CAPS[CREDIT_CAPS.length - 1];
/** Ispod ovoga agent jedva da ima šta da uradi. */
const LEAST_AGENT = 10;
/** Podeoci kad Rajka istražuje. Samo ona ume da iskoristi više od jednog ključa. */
export const AGENT_CAPS = [...CREDIT_CAPS.filter((cap) => cap >= LEAST_AGENT), 350, 500, 750, 1000];
export const ALL_CAPS = [...new Set([...CREDIT_CAPS, ...AGENT_CAPS])];
export const capsFor = (mode: WebMode) => (mode === "agent" ? AGENT_CAPS : CREDIT_CAPS);
export const findCreditCap = (value: unknown): number => ALL_CAPS.find((cap) => cap === value) ?? MAX_CREDIT_CAP;

/** Koliko strana sajta staje u granicu, ili 0 ako ne staje nijedna. */
export function pagesWithin(cap: number, max: number, credits: (pages: number) => number): number {
  let pages = max;
  while (pages > 0 && credits(pages) > cap) pages--;
  return pages;
}
/** „agent“ radi u više koraka i sam bira usluge, pa nema svoju cenu. */
export type WebMode = "off" | "agent" | keyof typeof WEB_CREDITS;

/** Najmanje kredita sa kojima opcija radi. Mapa i čitanje sajta uz manju granicu uzmu manje strana. */
export const leastCredits = (mode: WebMode): number =>
  mode === "off" ? 0 : mode === "agent" ? LEAST_AGENT : mode === "map" ? mapCredits(1) : mode === "crawl" ? crawlCredits(1) : WEB_CREDITS[mode];

/** Koliko jedno pitanje može da potroši uz ovu granicu. */
export function describeSpending(mode: WebMode, cap: number): string {
  if (mode === "off") return "Internet je isključen, pa se ne troši ništa.";
  if (leastCredits(mode) > cap) return `Ova opcija ne radi uz tu granicu: potrebno je ${leastCredits(mode)}.`;
  if (mode === "agent") return `Troši najviše ${cap} po pitanju. Kad stigne do granice, piše šta je našla, a ti biraš da li nastavlja.`;
  if (mode === "research" || mode === "deep") return `Troši od ${LEAST_RESEARCH[mode]} do ${WEB_CREDITS[mode]} po pitanju.`;
  const pages =
    mode === "map" ? pagesWithin(cap, WEB_LIMITS.mapPages, mapCredits)
    : mode === "crawl" ? pagesWithin(cap, WEB_LIMITS.crawlPages, crawlCredits)
    : 0;
  if (mode === "map") return `Troši najviše ${mapCredits(pages)} po pitanju, do ${pages} strana.`;
  if (mode === "crawl") return `Troši najviše ${crawlCredits(pages)} po pitanju, do ${pages} strana.`;
  if (mode === "extract") return `Troši najviše ${WEB_CREDITS.extract} po pitanju, do ${WEB_LIMITS.links} linkova.`;
  const searches = Math.min(WEB_LIMITS.searches, Math.floor(cap / WEB_CREDITS[mode]));
  return `Troši najviše ${searches * WEB_CREDITS[mode]} po pitanju. Pretraga: ${searches}.`;
}

export type WebChoice = {
  id: WebMode;
  name: string;
  /** Dve-tri reči, jer u meniju stoji u istom redu sa imenom. */
  brief: string;
  /** Za stranu Pomoć. */
  about: string;
  warning?: string;
  /** Šta piše dok traje. */
  working: string;
  /** Koliko kredita mora da bude slobodno da bi radilo. */
  needs: number;
};

export const WEB_CHOICES: WebChoice[] = [
  { id: "off", name: "Isključeno", brief: "Bez interneta", about: "Rajka odgovara bez interneta.", working: "", needs: 0 },
  {
    id: "agent",
    name: "Rajka istražuje",
    brief: "Za veći posao",
    about: "Za veći posao: sama pravi plan, traži, ulazi u svaki sajt i dopunjava šta fali. Traje više minuta.",
    working: "Rajka razmišlja o zadatku…",
    needs: LEAST_AGENT,
  },
  {
    id: "search",
    name: "Pretraga",
    brief: "Brza, za svaki dan",
    about: `Za svakodnevna pitanja, vesti i cene. Do ${WEB_LIMITS.searches} pretrage po pitanju, svaka 1 kredit.`,
    working: "Pretražujem internet…",
    needs: WEB_CREDITS.search,
  },
  {
    id: "advanced",
    name: "Napredna pretraga",
    brief: "Preciznija i sporija",
    about: `Preciznija i sporija, za podatke koje je teško naći. Do ${WEB_LIMITS.searches} pretrage po pitanju, svaka 2 kredita.`,
    working: "Pretražujem internet…",
    needs: WEB_CREDITS.advanced,
  },
  {
    id: "extract",
    name: "Čitanje linka",
    brief: "Strana koju pošalješ",
    about: `Pošalji link, a Rajka pročita tu stranu. Do ${WEB_LIMITS.links} linkova po pitanju, 1 kredit za 5 strana.`,
    working: "Čitam stranu…",
    needs: WEB_CREDITS.extract,
  },
  {
    id: "map",
    name: "Mapa sajta",
    brief: "Spisak svih strana",
    about: `Navedi sajt i dobijaš spisak njegovih strana, bez teksta. Do ${WEB_LIMITS.mapPages} strana, najviše ${WEB_CREDITS.map} kredita.`,
    working: "Pregledam sajt…",
    needs: WEB_CREDITS.map,
  },
  {
    id: "crawl",
    name: "Čitanje sajta",
    brief: "Više strana odjednom",
    about: `Navedi sajt i šta te zanima, a Rajka na njemu nađe i pročita te strane. Do ${WEB_LIMITS.crawlPages} strana, najviše ${WEB_CREDITS.crawl} kredita.`,
    working: "Čitam sajt…",
    needs: WEB_CREDITS.crawl,
  },
  {
    id: "research",
    name: "Izveštaj",
    brief: `${LEAST_RESEARCH.research}–${WEB_CREDITS.research} kredita`,
    about: "Tavily napiše izveštaj iz mnogo izvora, za veće teme. Može da traje nekoliko minuta.",
    warning: `Troši od ${LEAST_RESEARCH.research} do ${WEB_CREDITS.research} kredita po pitanju.`,
    working: "Pravim izveštaj, to može da traje nekoliko minuta…",
    needs: WEB_CREDITS.research,
  },
  {
    id: "deep",
    name: "Veliki izveštaj",
    brief: `${LEAST_RESEARCH.deep}–${WEB_CREDITS.deep} kredita`,
    about: "Za najveće teme, iz više uglova. Traje duže od običnog izveštaja.",
    warning: `Troši od ${LEAST_RESEARCH.deep} do ${WEB_CREDITS.deep} kredita po pitanju.`,
    working: "Pravim izveštaj, to može da traje i do deset minuta…",
    needs: WEB_CREDITS.deep,
  },
];

/** Nepoznat izbor znači bez interneta. */
export const findWebChoice = (id: unknown): WebChoice => WEB_CHOICES.find((choice) => choice.id === id) ?? WEB_CHOICES[0];
