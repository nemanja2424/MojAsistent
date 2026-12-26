import assert from "node:assert/strict";
import { test } from "node:test";
import { readAnswer } from "../src/lib/speech.ts";
import { joinAnswer, parseVisual, splitAnswer, withoutVisuals } from "../src/lib/visuals.ts";

const BAR = '{"type":"bar","title":"Troškovi","unit":"€","labels":["Januar","Februar"],"series":[{"name":"Hrana","values":[1200,null]}]}';
const answer = ["Evo:", "```prikaz", BAR, "```", "Kraj."].join("\n");

test("odgovor se deli na tekst i prikaze", () => {
  assert.deepEqual(splitAnswer(answer), [
    { kind: "text", text: "Evo:" },
    { kind: "prikaz", code: BAR, isClosed: true },
    { kind: "text", text: "Kraj." },
  ]);
  assert.equal(joinAnswer(splitAnswer(answer)), answer);
});

test("blok koji još stiže nije zatvoren", () => {
  const pieces = splitAnswer("```mermaid\nflowchart TD");
  assert.deepEqual(pieces, [{ kind: "mermaid", code: "flowchart TD", isClosed: false }]);
  assert.equal(joinAnswer(pieces), "```mermaid\nflowchart TD");
});

test("običan kod ostaje u tekstu, i kad se u njemu pominje prikaz", () => {
  const code = "````md\n```prikaz\n{}\n```\n````";
  assert.deepEqual(splitAnswer(code), [{ kind: "text", text: code }]);
});

test("prikaz bez oznake bloka se prepoznaje", () => {
  const diagram = 'flowchart TD\nA["Početak"] --> B{"Ima zadatak?"}\nB -- "Da" --> C["Kraj"]';
  const pieces = splitAnswer(`${BAR}\n\n${diagram}\n\nTo je sve.`);
  assert.deepEqual(pieces.filter(({ kind }) => kind !== "text"), [
    { kind: "prikaz", code: BAR, isClosed: true },
    { kind: "mermaid", code: diagram, isClosed: true },
  ]);
  assert.deepEqual(pieces.at(-1), { kind: "text", text: "\nTo je sve." });
  assert.equal(joinAnswer(splitAnswer(BAR)), `\`\`\`prikaz\n${BAR}\n\`\`\``);
});

test("prelomljen JSON i oznaka „json“ su isto prikaz", () => {
  const pretty = JSON.stringify(JSON.parse(BAR), null, 2);
  assert.deepEqual(splitAnswer(pretty), [{ kind: "prikaz", code: pretty, isClosed: true }]);
  assert.deepEqual(splitAnswer(`\`\`\`json\n${pretty}\n\`\`\``), [{ kind: "prikaz", code: pretty, isClosed: true }]);
});

test("običan JSON i reč flowchart u rečenici ostaju tekst", () => {
  for (const text of ['```json\n{"type":"user"}\n```', '{"name":"Marko"}', "flowchart TD je vrsta dijagrama."]) {
    assert.deepEqual(splitAnswer(text), [{ kind: "text", text }]);
  }
});

test("prikaz bez oznake koji još stiže nije zatvoren", () => {
  assert.deepEqual(splitAnswer(BAR.slice(0, 60)), [{ kind: "prikaz", code: BAR.slice(0, 60), isClosed: false }]);
});

test("zaboravljena zagrada se dodaje", () => {
  const kpi = '{"type":"kpi","title":"Mesec","items":[{"label":"Prihodi","value":"1.900 €"},{"label":"Ocena {1}","value":"4,6 / 5"';
  for (const end of ["]}", "}]", "}", "}]}}"]) assert.ok("visual" in parseVisual(kpi + end), end);
});

test("kružni grafikon prima jednu seriju i najviše šest delova", () => {
  const pie = (values: number[], count = 1) =>
    parseVisual(
      JSON.stringify({ type: "pie", title: "Udeo", labels: values.map(String), series: Array.from({ length: count }, () => ({ name: "Udeo", values })) }),
    );
  assert.ok("visual" in pie([50, 30, 20]));
  assert.ok("error" in pie([50, 30, 20], 2));
  assert.ok("error" in pie([1, 2, 3, 4, 5, 6, 7]));
  assert.ok("error" in pie([50, -10]));
  assert.ok("error" in pie([0, 0]));
});

test("neispravan prikaz vraća opis greške", () => {
  assert.ok("visual" in parseVisual(BAR));
  assert.ok("error" in parseVisual("{"));
  assert.ok("error" in parseVisual("nije JSON"));
  assert.ok("error" in parseVisual('{"type":"nepoznat"}'));
  const uneven = parseVisual(BAR.replace("[1200,null]", "[1200]"));
  assert.ok("error" in uneven && uneven.error.includes("one value for each label"));
});

test("kopiran grafikon je tabela", () => {
  const copied = withoutVisuals(answer);
  assert.ok(copied.includes("| Januar | 1.200 € |"));
  assert.ok(copied.includes("| Februar | – |"));
  assert.ok(!copied.includes("prikaz"));
});

test("prikaz se ne čita naglas", () => {
  const text = readAnswer(answer).map((part) => part.text).join(" ");
  assert.ok(text.includes("Prikaz je u poruci."));
  assert.ok(!text.includes("series"));
});
