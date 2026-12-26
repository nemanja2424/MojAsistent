import * as z from "zod";

// Prikaz je blok koda u samom odgovoru: ```prikaz sa JSON-om ili ```mermaid sa dijagramom. Zato se čuva i šalje dalje kao običan tekst.

const name = z.string().trim().min(1).max(120);
const amount = z.number();

/** Sve vrste grafikona imaju ista polja, pa se razlikuju samo po „type“. */
const CHART_TYPES = ["bar", "hbar", "line", "pie"] as const;
const isChart = (shown: Visual): shown is Chart => CHART_TYPES.some((type) => type === shown.type);

const chart = z
  .object({
    type: z.enum(CHART_TYPES),
    title: name,
    unit: z.string().trim().max(12).optional(),
    labels: z.array(z.coerce.string()).min(1).max(40),
    series: z.array(z.object({ name, values: z.array(amount.nullable()) })).min(1).max(6),
  })
  .refine(({ labels, series }) => series.every(({ values }) => values.length === labels.length), {
    path: ["series"],
    message: "every series needs exactly one value for each label",
  })
  .refine(
    ({ type, labels, series: [{ values }, ...others] }) =>
      type !== "pie" ||
      (others.length === 0 && labels.length <= 6 && values.every((value) => (value ?? 0) >= 0) && values.some((value) => value)),
    { path: ["type"], message: "a pie needs exactly one series, at most 6 labels (merge the smallest), and no negative values" },
  );

const points = z.array(z.string().trim().min(1).max(240)).min(1).max(8);
const swot = z.object({
  type: z.literal("swot"),
  title: name,
  strengths: points,
  weaknesses: points,
  opportunities: points,
  threats: points,
});

const kpi = z.object({
  type: z.literal("kpi"),
  title: name,
  items: z
    .array(
      z.object({
        label: name,
        value: z.union([amount, z.string().trim().min(1).max(40)]),
        change: z.string().trim().max(40).optional(),
        tone: z.enum(["good", "bad", "neutral"]).optional(),
        note: z.string().trim().max(120).optional(),
      }),
    )
    .min(1)
    .max(12),
  charts: z.array(chart).max(4).optional(),
});

const visual = z.discriminatedUnion("type", [chart, swot, kpi]);

export type Chart = z.infer<typeof chart>;
export type Swot = z.infer<typeof swot>;
export type Kpi = z.infer<typeof kpi>;
export type Visual = z.infer<typeof visual>;

/** Dodaje zagrade koje je model zaboravio i izbacuje suvišne. To je najčešća greška slabijih modela. */
function fixBrackets(json: string): string {
  const open: string[] = [];
  const fixed = json.replace(/"(?:[^"\\]|\\.)*"|[{}[\]]/g, (sign) => {
    if (sign === "{" || sign === "[") open.push(sign === "{" ? "}" : "]");
    if (sign !== "}" && sign !== "]") return sign;
    const match = open.lastIndexOf(sign);
    return match === -1 ? "" : open.splice(match).reverse().join("");
  });
  return fixed + open.reverse().join("");
}

function parseJson(code: string): unknown {
  try {
    return JSON.parse(code);
  } catch (error) {
    try {
      return JSON.parse(fixBrackets(code));
    } catch {
      throw error; // modelu treba greška iz onoga što je sam napisao
    }
  }
}

/** Prikaz iz bloka, ili opis greške na engleskom, koji ide modelu na ispravku. */
export function parseVisual(code: string): { visual: Visual } | { error: string } {
  let data: unknown;
  try {
    data = parseJson(code);
  } catch (error) {
    return { error: `Not valid JSON: ${(error as Error).message}` };
  }
  const result = visual.safeParse(data);
  return result.success ? { visual: result.data } : { error: z.prettifyError(result.error) };
}

export type VisualKind = "prikaz" | "mermaid";
export type Piece =
  | { kind: "text"; text: string }
  /** `isClosed` je false dok ne stigne kraj bloka. U gotovom odgovoru i takav može da bude ceo. */
  | { kind: VisualKind; code: string; isClosed: boolean };

const FENCE = /^\s*(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
// Slabiji modeli izostave oznaku bloka, ili umesto „prikaz“ napišu „json“, pa se prikaz prepoznaje i po sadržaju.
const VISUAL_START = new RegExp(`^\\s*\\{\\s*"type"\\s*:\\s*"(?:${[...CHART_TYPES, "swot", "kpi"].join("|")})"`);
const DIAGRAM_START = /^\s*(?:flowchart|graph)\s+(?:TD|TB|BT|LR|RL)\s*;?\s*$/;
const DIAGRAM_LINE = /-->|==>|-\.->|^\s*subgraph\b|^\s*end\s*$/;

/** Da li je JSON objekat zatvoren. Zagrade u navodnicima se ne broje. */
function isBalanced(json: string): boolean {
  const signs = json.replace(/"(?:[^"\\]|\\.)*"/g, "");
  return !signs.includes('"') && signs.split("{").length === signs.split("}").length;
}

/** Prikaz bez oznake bloka koji počinje u redu `start`; `end` je prvi red posle njega. */
function readBare(lines: string[], start: number): { piece: Piece; end: number } | null {
  const isBlank = (index: number) => !lines[index]?.trim();
  if (DIAGRAM_START.test(lines[start])) {
    let end = start + 1;
    while (end < lines.length && !FENCE.test(lines[end]) && (!isBlank(end) || DIAGRAM_LINE.test(lines[end + 1] ?? ""))) end += 1;
    return { piece: { kind: "mermaid", code: lines.slice(start, end).join("\n"), isClosed: end < lines.length }, end };
  }
  // Uredno prelomljen JSON ima „type“ tek u sledećem redu.
  if (!lines[start].trimStart().startsWith("{") || !VISUAL_START.test(lines.slice(start, start + 2).join("\n"))) return null;
  let end = start + 1;
  const code = () => lines.slice(start, end).join("\n");
  while (end < lines.length && !isBalanced(code()) && !isBlank(end) && !FENCE.test(lines[end])) end += 1;
  return { piece: { kind: "prikaz", code: code(), isClosed: end < lines.length || isBalanced(code()) }, end };
}

function visualKind(language: string, code: string): VisualKind | null {
  const name = language.toLowerCase();
  if (name === "prikaz" || name === "mermaid") return name;
  if (name !== "" && name !== "json") return null;
  if (VISUAL_START.test(code)) return "prikaz";
  return DIAGRAM_START.test(code.trimStart().split("\n")[0]) ? "mermaid" : null;
}

/** Odgovor podeljen na tekst i prikaze, redom. Običan kod ostaje u tekstu. */
export function splitAnswer(answer: string): Piece[] {
  const lines = answer.split("\n");
  const pieces: Piece[] = [];
  let text: string[] = [];
  const endText = () => {
    if (text.length > 0) pieces.push({ kind: "text", text: text.join("\n") });
    text = [];
  };

  let index = 0;
  while (index < lines.length) {
    const [, mark, language = ""] = FENCE.exec(lines[index]) ?? [];
    if (!mark) {
      const bare = readBare(lines, index);
      if (bare) {
        endText();
        pieces.push(bare.piece);
      } else text.push(lines[index]);
      index = bare?.end ?? index + 1;
      continue;
    }
    let end = index + 1;
    while (end < lines.length) {
      const closing = FENCE.exec(lines[end]);
      if (closing && !closing[2] && closing[1].startsWith(mark)) break;
      end += 1;
    }
    const code = lines.slice(index + 1, end).join("\n");
    const kind = visualKind(language, code);
    if (kind) {
      endText();
      pieces.push({ kind, code, isClosed: end < lines.length });
    } else text.push(...lines.slice(index, end + 1));
    index = end + 1;
  }
  endText();
  return pieces;
}

export const joinAnswer = (pieces: Piece[]) =>
  pieces
    .map((piece) => (piece.kind === "text" ? piece.text : `\`\`\`${piece.kind}\n${piece.code}${piece.isClosed ? "\n```" : ""}`))
    .join("\n");

const numbers = new Intl.NumberFormat("sr-Latn-RS", { maximumFractionDigits: 2 });

export const formatValue = (value: number | null, unit = "") =>
  value === null ? "–" : `${numbers.format(value)}${unit && (unit === "%" ? unit : ` ${unit}`)}`;

export const SWOT_PARTS = [
  { key: "strengths", title: "Snage" },
  { key: "weaknesses", title: "Slabosti" },
  { key: "opportunities", title: "Prilike" },
  { key: "threats", title: "Pretnje" },
] as const;

const cell = (text: string) => text.replace(/\s+/g, " ").replaceAll("|", "\\|");
const row = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;

function toMarkdown(shown: Visual): string {
  const title = `**${shown.title}**`;
  if (isChart(shown)) {
    return [
      title,
      "",
      row(["", ...shown.series.map((series) => series.name)]),
      row(["---", ...shown.series.map(() => "---")]),
      ...shown.labels.map((label, index) => row([label, ...shown.series.map(({ values }) => formatValue(values[index], shown.unit))])),
    ].join("\n");
  }
  if (shown.type === "swot") {
    return [title, ...SWOT_PARTS.map((part) => `${part.title}:\n${shown[part.key].map((point) => `- ${point}`).join("\n")}`)].join("\n\n");
  }
  const items = shown.items.map(({ label, value, change, note }) => {
    const details = [change, note].filter(Boolean).join(", ");
    return `- ${label}: ${typeof value === "number" ? formatValue(value) : value}${details && ` (${details})`}`;
  });
  return [`${title}\n\n${items.join("\n")}`, ...(shown.charts ?? []).map(toMarkdown)].join("\n\n");
}

/** Odgovor za kopiranje i sažimanje: umesto JSON-a stoje tabele i liste. Dijagram ostaje kao Mermaid kod. */
export const withoutVisuals = (answer: string) =>
  splitAnswer(answer)
    .map((piece) => {
      if (piece.kind === "text") return piece.text;
      const parsed = piece.kind === "prikaz" ? parseVisual(piece.code) : null;
      return parsed && "visual" in parsed ? `\n${toMarkdown(parsed.visual)}\n` : joinAnswer([piece]);
    })
    .join("\n");
