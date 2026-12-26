import * as z from "zod";

// Prikaz je blok koda u samom odgovoru: ```prikaz sa JSON-om ili ```mermaid sa dijagramom. Zato se čuva i šalje dalje kao običan tekst.

const name = z.string().trim().min(1).max(120);
const amount = z.number();

/** Sve vrste grafikona imaju ista polja, pa se razlikuju samo po „type“ i po tome koliko podataka primaju. */
const CHART_LIMITS = {
  bar: { labels: [1, 24], series: 6 },
  hbar: { labels: [1, 24], series: 6 },
  line: { labels: [1, 40], series: 6 },
  pie: { labels: [1, 6], series: 1 },
  funnel: { labels: [2, 8], series: 1 },
  radar: { labels: [3, 10], series: 3 },
  heatmap: { labels: [1, 31], series: 12 },
} as const;
type ChartType = keyof typeof CHART_LIMITS;
const CHART_TYPES = Object.keys(CHART_LIMITS) as ChartType[];
const isChart = (shown: Visual): shown is Chart => shown.type in CHART_LIMITS;

const chart = z
  .object({
    type: z.enum(CHART_TYPES),
    title: name,
    unit: z.string().trim().max(12).optional(),
    labels: z.array(z.coerce.string()).min(1),
    series: z.array(z.object({ name, values: z.array(amount.nullable()) })).min(1),
  })
  .superRefine(({ type, labels, series }, context) => {
    const { labels: [fewest, most], series: mostSeries } = CHART_LIMITS[type];
    const report = (message: string) => context.addIssue({ code: "custom", message });
    if (series.some(({ values }) => values.length !== labels.length)) report("every series needs exactly one value for each label");
    if (labels.length < fewest || labels.length > most) report(`"${type}" takes ${fewest} to ${most} labels`);
    if (series.length > mostSeries) report(`"${type}" takes at most ${mostSeries} series`);
    if (type !== "pie" && type !== "funnel") return;
    const values = series[0].values.map((value) => value ?? 0);
    if (values.some((value) => value < 0)) report(`"${type}" cannot show negative values`);
    // Od prvog koraka levka i od zbira pite računaju se procenti.
    if (!(type === "funnel" ? values[0] : values.some((value) => value > 0))) report(`"${type}" needs values above zero`);
  });

const point = z.string().trim().min(1).max(240);
const points = z.array(point).max(8).default([]);

const swot = z.object({ type: z.literal("swot"), title: name, strengths: points, weaknesses: points, opportunities: points, threats: points });
const eisenhower = z.object({ type: z.literal("eisenhower"), title: name, do: points, schedule: points, delegate: points, drop: points });
const canvas = z.object({
  type: z.literal("canvas"),
  title: name,
  partners: points,
  activities: points,
  resources: points,
  value: points,
  relationships: points,
  channels: points,
  segments: points,
  costs: points,
  revenue: points,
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

const goals = z.object({
  type: z.literal("goals"),
  title: name,
  items: z
    .array(
      z.object({ label: name, current: amount.min(0), target: amount.positive(), unit: z.string().trim().max(12).optional(), note: point.optional() }),
    )
    .min(1)
    .max(12),
});

const board = z.object({
  type: z.literal("board"),
  title: name,
  columns: z
    .array(z.object({ name, cards: z.array(z.object({ title: point, note: point.optional(), tag: z.string().trim().max(40).optional() })).max(12) }))
    .min(2)
    .max(7),
});

const timeline = z.object({
  type: z.literal("timeline"),
  title: name,
  events: z
    .array(z.object({ when: name, title: point, text: point.optional(), status: z.enum(["done", "current", "planned"]).optional() }))
    .min(1)
    .max(20),
});

const day = z.iso.date();
const gantt = z
  .object({
    type: z.literal("gantt"),
    title: name,
    tasks: z.array(z.object({ name, start: day, end: day, group: z.string().trim().max(40).optional() })).min(1).max(20),
  })
  .refine(({ tasks }) => tasks.every(({ start, end }) => start <= end), { path: ["tasks"], message: "a task cannot end before it starts" })
  .refine(({ tasks }) => new Set(tasks.map(({ group }) => group)).size <= 6, { path: ["tasks"], message: "at most 6 different groups" });

const VISUALS = [chart, swot, eisenhower, canvas, kpi, goals, board, timeline, gantt] as const;
const visual = z.discriminatedUnion("type", VISUALS);
const VISUAL_TYPES = [...CHART_TYPES, "swot", "eisenhower", "canvas", "kpi", "goals", "board", "timeline", "gantt"];

export type Chart = z.infer<typeof chart>;
export type Matrix = z.infer<typeof swot> | z.infer<typeof eisenhower> | z.infer<typeof canvas>;
export type Kpi = z.infer<typeof kpi>;
export type Goals = z.infer<typeof goals>;
export type Board = z.infer<typeof board>;
export type Timeline = z.infer<typeof timeline>;
export type Gantt = z.infer<typeof gantt>;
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
    // U uputstvu upitnik označava polje koje sme da izostane, pa slabiji model ume da ga prepiše u ime polja.
    data = parseJson(code.replace(/"(\w+)\?"(?=\s*:)/g, '"$1"'));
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
const VISUAL_START = new RegExp(`^\\s*\\{\\s*"type"\\s*:\\s*"(?:${VISUAL_TYPES.join("|")})"`);
const DIAGRAM_START = /^\s*(?:(?:flowchart|graph)\s+(?:TD|TB|BT|LR|RL)|mindmap|sequenceDiagram|erDiagram)\s*;?\s*$/;
const DIAGRAM_LINE = /-->|==>|-\.->|->>|--[o|]|^\s*(?:subgraph|participant|actor)\b|^\s*end\s*$/;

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

const percents = new Intl.NumberFormat("sr-Latn-RS", { style: "percent", maximumFractionDigits: 1 });
export const formatPercent = (share: number) => percents.format(share);

export const formatValue = (value: number | null, unit = "") =>
  value === null ? "–" : `${numbers.format(value)}${unit && (unit === "%" ? unit : ` ${unit}`)}`;

type MatrixPart = { key: string; title: string; hint?: string; points: string[] };

/** Polja matrice redom kojim se prikazuju. */
export function getParts(matrix: Matrix): MatrixPart[] {
  if (matrix.type === "swot") {
    return [
      { key: "strengths", title: "Snage", points: matrix.strengths },
      { key: "weaknesses", title: "Slabosti", points: matrix.weaknesses },
      { key: "opportunities", title: "Prilike", points: matrix.opportunities },
      { key: "threats", title: "Pretnje", points: matrix.threats },
    ];
  }
  if (matrix.type === "eisenhower") {
    return [
      { key: "do", title: "Uradi odmah", hint: "Hitno i važno", points: matrix.do },
      { key: "schedule", title: "Zakaži", hint: "Važno, nije hitno", points: matrix.schedule },
      { key: "delegate", title: "Prebaci drugom", hint: "Hitno, nije važno", points: matrix.delegate },
      { key: "drop", title: "Izbaci", hint: "Ni hitno ni važno", points: matrix.drop },
    ];
  }
  return [
    { key: "partners", title: "Ključni partneri", points: matrix.partners },
    { key: "activities", title: "Ključne aktivnosti", points: matrix.activities },
    { key: "resources", title: "Ključni resursi", points: matrix.resources },
    { key: "value", title: "Ponuda vrednosti", points: matrix.value },
    { key: "relationships", title: "Odnos sa kupcima", points: matrix.relationships },
    { key: "channels", title: "Kanali", points: matrix.channels },
    { key: "segments", title: "Segmenti kupaca", points: matrix.segments },
    { key: "costs", title: "Troškovi", points: matrix.costs },
    { key: "revenue", title: "Prihodi", points: matrix.revenue },
  ];
}

/** "2026-03-05" -> "5. 3. 2026." */
export const formatDate = (date: string) => `${Number(date.slice(8))}. ${Number(date.slice(5, 7))}. ${date.slice(0, 4)}.`;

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
  const list = (items: string[]) => items.map((item) => `- ${item}`).join("\n");
  const withNote = (text: string, ...notes: (string | undefined)[]) => {
    const details = notes.filter(Boolean).join(", ");
    return details ? `${text} (${details})` : text;
  };
  switch (shown.type) {
    case "kpi": {
      const items = shown.items.map(({ label, value, change, note }) =>
        withNote(`${label}: ${typeof value === "number" ? formatValue(value) : value}`, change, note),
      );
      return [title, list(items), ...(shown.charts ?? []).map(toMarkdown)].join("\n\n");
    }
    case "goals":
      return [
        title,
        list(shown.items.map(({ label, current, target, unit, note }) =>
          withNote(`${label}: ${formatValue(current)} od ${formatValue(target, unit)}`, note))),
      ].join("\n\n");
    case "board":
      return [title, ...shown.columns.map(({ name, cards }) => `${name}:\n${list(cards.map((card) => withNote(card.title, card.tag, card.note)))}`)].join("\n\n");
    case "timeline":
      return [title, list(shown.events.map((event) => `${event.when}: ${withNote(event.title, event.text)}`))].join("\n\n");
    case "gantt":
      return [title, list(shown.tasks.map((task) => withNote(`${task.name}: ${formatDate(task.start)} – ${formatDate(task.end)}`, task.group)))].join("\n\n");
    default:
      return [title, ...getParts(shown).filter(({ points }) => points.length > 0).map((part) => `${part.title}:\n${list(part.points)}`)].join("\n\n");
  }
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
