import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { newLog, summarizeLog } from "../src/lib/answer-info.ts";
import { nameDocsCall } from "../src/lib/docs-info.ts";
import { docsFunctions, docsRules, docsShape, fitResult, MAX_RESULT, MAX_RESULTS, readDocsTools, type Docs } from "../src/lib/docs-text.ts";
import { callMcpTool, connectMcp, listMcpTools, McpError, readReply } from "../src/lib/mcp.ts";
import { lookupSchema } from "../src/lib/planner-tools.ts";

const TOOLS = [
  { name: "trazi", description: " Traži. ", inputSchema: { type: "object", properties: { tekst: { type: "string" } } } },
  { name: "izmeni_tekst", description: "Menja." },
  { name: "novi_alat", description: "Nepoznat." },
  { name: "cita_se", annotations: { readOnlyHint: true } },
  { name: "loše ime" },
];
const docs: Docs = { tools: readDocsTools(TOOLS), about: "Prvo pronađi stavku.", problem: "", whyNoChanges: "", isAsked: true, questionId: "1", earlier: [], left: MAX_RESULTS };

test("nepoznat alat se računa kao izmena, osim kad server kaže da samo čita", () => {
  assert.deepEqual(docs.tools.map(({ name, isRead }) => [name, isRead]), [["trazi", true], ["izmeni_tekst", false], ["novi_alat", false], ["cita_se", true]]);
});

test("alati za oba načina rada", () => {
  const { type, name, tools } = docsFunctions(docs);
  assert.deepEqual([type, name, tools.length], ["namespace", "asi_docs", 4]);
  assert.deepEqual(tools[1].parameters, { type: "object", properties: {} });
  const schema = JSON.stringify(lookupSchema([], [], null, null, docsShape(docs)));
  assert.match(schema, /"docs".*"izmeni_tekst"/);
  assert.doesNotMatch(schema, /"lookups"|"jobs"/);
});

test("uputstvo kaže kad ne radi, kad se samo čita i šta je već urađeno", () => {
  assert.match(docsRules(docs, true), /Prvo pronađi stavku\./);
  assert.match(docsRules({ ...docs, tools: [], problem: "it does not respond" }, true), /you cannot use it: it does not respond/);
  assert.match(docsRules({ ...docs, whyNoChanges: "a job only reads" }, false), /only read it, because a job only reads/);
  assert.match(docsRules({ ...docs, earlier: ["nova_verzija(broj: 1)"] }, true), /Already done[\s\S]*nova_verzija/);
});

test("predugačak rezultat se prekida i to piše", () => {
  assert.equal(fitResult("kratko", 5000), "kratko");
  assert.match(fitResult("a".repeat(MAX_RESULT + 1), MAX_RESULTS), /only the first 40000 of 40001/);
  assert.match(fitResult("a".repeat(2000), 10), /^Error/);
});

test("ispod odgovora piše ono što je u ASI Docs-u uspelo", () => {
  const log = newLog();
  const call = { round: 1, asked: "", ignored: [], found: null, problem: "", ms: 0 };
  log.planner = { isShared: false, isDirect: true, isBroken: false, calls: [
    { ...call, name: nameDocsCall("trazi") }, { ...call, name: nameDocsCall("izmeni_tekst"), result: "Upisano" }, { ...call, name: nameDocsCall("nova_verzija"), problem: "Odbijeno" },
    { ...call, name: "Dodavanje obaveze", result: "Dodato" },
  ] };
  assert.deepEqual(summarizeLog(log).looks, ["ASI Docs: pretraga", "ASI Docs: izmena teksta"]);
});

test("odgovor se čita iz JSON-a i iz niza događaja", () => {
  assert.deepEqual(readReply('{"id":3,"result":{"a":1}}', false, 3)?.result, { a: 1 });
  assert.deepEqual(readReply('event: message\r\ndata: {"method":"x"}\r\n\r\nevent: message\r\ndata: {"id":3,\r\ndata: "result":{"a":2}}\r\n\r\n', true, 3)?.result, { a: 2 });
  assert.equal(readReply('{"id":4,"result":{}}', false, 3), null);
  assert.equal(readReply("<html>", false, 3), null);
});

const readBody = async (request: IncomingMessage) => {
  let text = "";
  for await (const chunk of request) text += chunk;
  return JSON.parse(text);
};

test("veza, spisak alata, poziv i odbijen ključ", async () => {
  const seen: string[] = [];
  const server = createServer(async (request, response) => {
    const { id, method, params } = await readBody(request);
    if (request.headers.authorization !== "Bearer dobar") return void response.writeHead(401).end('{"error":"ne"}');
    seen.push(`${method} ${request.headers["mcp-session-id"] ?? "-"}`);
    if (id === undefined) return void response.writeHead(202).end();
    if (method === "tools/call" && params.name === "zaboravljen") return void response.writeHead(404).end();
    const result =
      method === "initialize" ? { protocolVersion: "2025-06-18", instructions: " Uputstvo " }
      : method === "tools/list" ? (params.cursor ? { tools: [TOOLS[1]] } : { tools: [TOOLS[0]], nextCursor: "2" })
      : { content: [{ type: "text", text: params.arguments.tekst }], isError: params.name === "greska" };
    response.writeHead(200, { "Content-Type": "text/event-stream", ...(method === "initialize" && { "Mcp-Session-Id": "s1" }) });
    response.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, result })}\n\n`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
    const connection = await connectMcp(url, "dobar");
    assert.equal(connection.instructions, "Uputstvo");
    assert.deepEqual((await listMcpTools(connection)).map(({ name }) => name), ["trazi", "izmeni_tekst"]);
    assert.deepEqual(await callMcpTool(connection, "trazi", { tekst: "zdravo" }), { text: "zdravo", isError: false });
    assert.equal((await callMcpTool(connection, "greska", { tekst: "ne" })).isError, true);
    await assert.rejects(callMcpTool(connection, "zaboravljen", {}), (error: McpError) => error.reason === "session");
    await assert.rejects(connectMcp(url, "los"), (error: McpError) => error.reason === "key");
    assert.deepEqual(seen.slice(0, 3), ["initialize -", "notifications/initialized s1", "tools/list s1"]);
  } finally {
    server.close();
  }
});
