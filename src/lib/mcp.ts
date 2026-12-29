// Veza sa MCP serverom preko HTTP-a (Streamable HTTP): spisak alata i poziv jednog alata. Šta alati znače, zna onaj ko ovo zove.

const PROTOCOL = "2025-06-18";
const TIMEOUT = 30_000;

/**
 * - „key“: server ne prihvata ključ
 * - „session“: server je zaboravio vezu, pa treba nova
 * - „down“: ne odgovara, ili odgovor nije razumljiv
 * - „rejected“: razumeo je zahtev i odbio ga
 */
export class McpError extends Error {
  constructor(readonly reason: "key" | "session" | "down" | "rejected", message: string) {
    super(message);
  }
}

export type McpConnection = { url: string; key: string; sessionId: string | null; protocol: string; instructions: string };
export type McpTool = { name: string; description?: string; inputSchema?: Record<string, unknown>; annotations?: { readOnlyHint?: boolean } };

type Reply = { id?: unknown; result?: Record<string, unknown>; error?: { code?: number; message?: string } };

/** Odgovor stiže kao JSON, ili kao niz događaja u kome je i on. */
export function readReply(body: string, isStream: boolean, id: number): Reply | null {
  const texts = isStream
    ? body.split(/\r?\n\r?\n/).map((event) => event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).replace(/^ /, "")).join("\n"))
    : [body];
  for (const text of texts) {
    if (!text.trim()) continue;
    try {
      const reply = [JSON.parse(text)].flat().find((message) => message?.id === id);
      if (reply) return reply;
    } catch {} // događaj koji nije poruka
  }
  return null;
}

let lastId = 0;

/** `isNotice` je obaveštenje, na koje se odgovor ne čeka. */
async function send(connection: McpConnection, method: string, params: object, stop?: AbortSignal, isNotice = false): Promise<Record<string, unknown>> {
  const id = (lastId += 1);
  const timeout = AbortSignal.timeout(TIMEOUT);
  let response: Response;
  let body: string;
  try {
    response = await fetch(connection.url, {
      method: "POST",
      // Ključ ne sme da ode na drugu adresu.
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${connection.key}`,
        ...(method !== "initialize" && { "MCP-Protocol-Version": connection.protocol }),
        ...(connection.sessionId && { "Mcp-Session-Id": connection.sessionId }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", method, params, ...(!isNotice && { id }) }),
      signal: stop ? AbortSignal.any([stop, timeout]) : timeout,
    });
    body = await response.text();
  } catch (error) {
    stop?.throwIfAborted();
    throw new McpError("down", `${method}: ${(error as Error).message}`);
  }
  if (response.status === 401 || response.status === 403) throw new McpError("key", `${method}: ${response.status}`);
  if (response.status === 404 && connection.sessionId) throw new McpError("session", `${method}: 404`);
  if (isNotice && response.ok) return {};
  const reply = readReply(body, response.headers.get("content-type")?.includes("text/event-stream") ?? false, id);
  if (reply?.error) throw new McpError("rejected", reply.error.message ?? "Zahtev je odbijen.");
  if (!response.ok || !reply?.result) throw new McpError("down", `${method}: ${response.status}`);
  connection.sessionId = response.headers.get("mcp-session-id") ?? connection.sessionId;
  return reply.result;
}

export async function connectMcp(url: string, key: string, stop?: AbortSignal): Promise<McpConnection> {
  const connection: McpConnection = { url, key, sessionId: null, protocol: PROTOCOL, instructions: "" };
  const result = await send(connection, "initialize", { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "MojAsistent", version: "1.0" } }, stop);
  if (typeof result.protocolVersion === "string") connection.protocol = result.protocolVersion;
  if (typeof result.instructions === "string") connection.instructions = result.instructions.trim();
  await send(connection, "notifications/initialized", {}, stop, true);
  return connection;
}

const MAX_PAGES = 10;

export async function listMcpTools(connection: McpConnection, stop?: AbortSignal): Promise<McpTool[]> {
  const tools: McpTool[] = [];
  let cursor: unknown;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await send(connection, "tools/list", cursor ? { cursor } : {}, stop);
    if (Array.isArray(result.tools)) tools.push(...(result.tools as McpTool[]));
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return tools;
}

/** `isError` je greška samog alata, sa tekstom koji kaže šta nije u redu. */
export async function callMcpTool(connection: McpConnection, name: string, input: object, stop?: AbortSignal): Promise<{ text: string; isError: boolean }> {
  const { content, structuredContent, isError } = await send(connection, "tools/call", { name, arguments: input }, stop);
  const texts = (Array.isArray(content) ? content : []).flatMap((part: { type?: string; text?: string }) => (part.type === "text" && part.text ? [part.text] : []));
  return { text: texts.join("\n") || (structuredContent ? JSON.stringify(structuredContent) : ""), isError: isError === true };
}
