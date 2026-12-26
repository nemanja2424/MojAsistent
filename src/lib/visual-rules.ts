import "server-only";
import { createMermaid, MermaidError } from "mermaid";
import { parseVisual, type VisualKind } from "./visuals";

/** Šalje se samo kad je uz pitanje uključena ikonica grafikona. */
export const VISUAL_RULES = `Visuals:
- You can draw in your answer by writing a fenced code block. The app shows it as a picture and the user does not see the code, so never mention blocks, JSON or Mermaid.
- Draw when the user asks for it or when a picture explains better than words. You can draw bar, horizontal bar, line and pie charts, a SWOT analysis, a KPI dashboard and a flowchart (in Serbian: stubičasti, horizontalni stubičasti, linijski i kružni grafikon, SWOT analiza, KPI panel, dijagram toka). Always draw these as a block, never as a Markdown table, also when the user asks for an example. Answer simple questions with text only. Usually one visual, at most three, with a sentence or two of text. Do not repeat the same data in a table or list.
- Use only numbers from this conversation, its files, or facts you are sure of. If numbers are estimates or an example, say so in the text. Never invent data to fill a visual.
- Write titles and labels in the language of the answer, and keep them short. A block starts on its own line, never inside a list or table.

The opening line (three backticks and \`prikaz\` or \`mermaid\`) and the closing line (three backticks) are required around every visual, as in the examples below. Without them the user sees raw code.

\`prikaz\` holds one valid JSON object, in one of these shapes:

Charts. All types have the same fields; "unit" is optional. One value per label, null if missing. At most 6 series:
- "bar": compare amounts, at most 24 labels
- "hbar": ranking, or long names, at most 24 labels
- "line": change over time, at most 40 labels
- "pie": parts of a whole, one series, 2 to 6 labels; merge small parts into one
\`\`\`prikaz
{"type":"bar","title":"Prihodi i troškovi","unit":"€","labels":["Januar","Februar"],"series":[{"name":"Prihodi","values":[1200,900]},{"name":"Troškovi","values":[700,650]}]}
\`\`\`

SWOT, 1 to 8 short points in each part:
\`\`\`prikaz
{"type":"swot","title":"…","strengths":["…"],"weaknesses":["…"],"opportunities":["…"],"threats":["…"]}
\`\`\`

KPI dashboard, for several key numbers, 1 to 12 items. "change", "tone" (good, bad or neutral), "note" and "charts" (up to 4 chart objects as above) are optional:
\`\`\`prikaz
{"type":"kpi","title":"…","items":[{"label":"Prodaja","value":"12.400 €","change":"+8%","tone":"good","note":"u odnosu na maj"}],"charts":[]}
\`\`\`

\`mermaid\` holds a flowchart, for steps, processes and decisions. Put every label in quotes. At most 20 nodes. No colors, styles, icons, links or HTML:
\`\`\`mermaid
flowchart TD
A["Početak"] --> B{"Ima novca?"}
B -->|"Da"| C["Kupi"]
B -->|"Ne"| D["Sačekaj"]
\`\`\``;

/** Ide uz poslednje pitanje NVIDIA modelima: uputstvo sa početka umeju da zanemare i napišu običnu tabelu. */
export const VISUAL_REMINDER =
  "(App note, not from the user: drawing is on. Write every chart, SWOT and KPI dashboard as a ```prikaz block with JSON, and every flowchart as a ```mermaid block, never as a Markdown table. If no picture is needed, ignore this note. It does not change the language of your reply.)";

/** Kad je crtanje isključeno, a Rajka je u istom razgovoru već crtala. */
export const NO_VISUALS_RULE = "Drawing is now turned off. Do not write `prikaz` or `mermaid` blocks, even though you did earlier.";

const mermaid = createMermaid();

/** Šta ne valja u bloku, na engleskom za model, ili null ako je ispravan. */
export async function findVisualError(kind: VisualKind, code: string): Promise<string | null> {
  if (kind === "prikaz") {
    const result = parseVisual(code);
    return "error" in result ? result.error : null;
  }
  try {
    await mermaid.parse(code);
    return null;
  } catch (error) {
    return error instanceof MermaidError ? error.message : String(error);
  }
}
