// Redosled je bitan: Android aplikacija, Edge i Opera u opisu navode i Chrome, a Chrome i Safari.
const BROWSERS: [RegExp, string][] = [
  [/MojAsistentApp/, "aplikacija"], [/Edg/, "Edge"], [/OPR\//, "Opera"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/Android/, "Android telefon"], [/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Windows/, "Windows računar"], [/Macintosh/, "Mac računar"], [/Linux/, "Linux računar"],
];
const find = (list: [RegExp, string][], text: string) => list.find(([pattern]) => pattern.test(text))?.[1];

/** Kratak opis iz zaglavlja `User-Agent`, npr. „Android telefon, Chrome“. */
export function describeDevice(userAgent: string | null): string {
  const text = userAgent ?? "";
  return [find(SYSTEMS, text), find(BROWSERS, text)].filter(Boolean).join(", ") || "Nepoznat uređaj";
}
