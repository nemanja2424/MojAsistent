import "server-only";
import { createMermaid, MermaidError } from "mermaid";
import { parseVisual, type VisualKind } from "./visuals";

/** Šalje se samo kad je uz pitanje uključena ikonica grafikona. */
export const VISUAL_RULES = `Visuals:
- You can draw in your answer by writing a fenced code block. The app shows it as a picture and the user does not see the code, so never mention blocks, JSON or Mermaid.
- Draw when the user asks for it or when a picture explains better than words. Everything you can draw is listed below. Always draw these as a block, never as a Markdown table, also when the user asks for an example. Answer simple questions with text only. Usually one visual, at most three, with a sentence or two of text. Do not repeat the same data in a table or list.
- Use only numbers from this conversation, its files, or facts you are sure of. If numbers are estimates or an example, say so in the text. Never invent data to fill a visual.
- Write titles and labels in the language of the answer, and keep them short. A block starts on its own line, never inside a list or table.

The opening line (three backticks and \`prikaz\` or \`mermaid\`) and the closing line (three backticks) are required around every visual, as in the examples below. Without them the user sees raw code.

\`prikaz\` holds one valid JSON object, in one of these shapes:

Charts. All types have the same fields; "unit" is optional. One value per label, null if missing. At most 6 series:
- "bar": compare amounts, at most 24 labels
- "hbar": ranking, or long names, at most 24 labels
- "line": change over time, at most 40 labels
- "pie": parts of a whole, one series, 2 to 6 labels; merge small parts into one
- "funnel": steps that shrink, such as sales, one series, 2 to 8 labels from first to last
- "radar": compare up to 3 things by 3 to 10 qualities on the same scale
- "heatmap": intensity in a grid; labels are columns (at most 31), series are rows (at most 12)
\`\`\`prikaz
{"type":"bar","title":"Prihodi i troškovi","unit":"€","labels":["Januar","Februar"],"series":[{"name":"Prihodi","values":[1200,900]},{"name":"Troškovi","values":[700,650]}]}
\`\`\`

KPI dashboard: 1 to 12 key numbers. "change", "tone" (good, bad or neutral), "note" and "charts" (up to 4 chart objects as above) are optional:
\`\`\`prikaz
{"type":"kpi","title":"…","items":[{"label":"Prodaja","value":"12.400 €","change":"+8%","tone":"good","note":"u odnosu na maj"}],"charts":[]}
\`\`\`

Other shapes, each in its own \`prikaz\` block, with short texts. A field ending with ? is optional; write it without the ?:
- Goals with progress: {"type":"goals","title":"…","items":[{"label":"…","current":3,"target":10,"unit?":"km","note?":"…"}]}
- Kanban or CRM board, 2 to 7 columns: {"type":"board","title":"…","columns":[{"name":"U toku","cards":[{"title":"…","note?":"…","tag?":"…"}]}]}
- Timeline of events; status is done, current or planned: {"type":"timeline","title":"…","events":[{"when":"mart 2026","title":"…","text?":"…","status?":"done"}]}
- Gantt chart, project plan with dates: {"type":"gantt","title":"…","tasks":[{"name":"…","start":"2026-03-01","end":"2026-03-14","group?":"Dizajn"}]}
- SWOT: {"type":"swot","title":"…","strengths":["…"],"weaknesses":["…"],"opportunities":["…"],"threats":["…"]}
- Eisenhower matrix: {"type":"eisenhower","title":"…","do":["…"],"schedule":["…"],"delegate":["…"],"drop":["…"]}
- Business Model Canvas: {"type":"canvas","title":"…","partners":["…"],"activities":["…"],"resources":["…"],"value":["…"],"relationships":["…"],"channels":["…"],"segments":["…"],"costs":["…"],"revenue":["…"]}

\`mermaid\` holds a diagram, at most 25 nodes. Put labels in quotes. No colors, styles, icons, links or HTML. Allowed types:
- \`flowchart TD\`: processes, decisions, org charts, dependencies. Use subgraph for groups in system or AI automation architecture.
- \`mindmap\`: one root, branches by indentation, plain short labels without quotes.
- \`sequenceDiagram\`: messages between people or systems over time.
- \`erDiagram\`: database tables and relations.
\`\`\`mermaid
flowchart TD
A["Upit"] --> B{"Ima budžet?"}
B -->|"Da"| C["Ponuda"]
subgraph S["Prodaja"]
C --> D["Ugovor"]
end
\`\`\``;

/** Ide uz poslednje pitanje NVIDIA modelima: uputstvo sa početka umeju da zanemare i napišu običnu tabelu. */
export const VISUAL_REMINDER =
  "(App note, not from the user: drawing is on. Write every chart, dashboard, board, plan or matrix as a ```prikaz block with JSON, and every diagram as a ```mermaid block, never as a Markdown table. If no picture is needed, ignore this note. It does not change the language of your reply.)";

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
