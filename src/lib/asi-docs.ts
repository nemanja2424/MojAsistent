import "server-only";
import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { cache } from "react";
import { DOCS_URL } from "./docs-info";
import { readDocsTools, type DocsTool } from "./docs-text";
import { callMcpTool, connectMcp, listMcpTools, McpError, type McpConnection } from "./mcp";
import type { User } from "./session";

// Veza sa ASI Docs-om. Svaki nalog ima svoj ključ, pa Rajka tamo vidi i sme samo ono što i vlasnik ključa.

const MCP_URL = `${DOCS_URL}/mcp`;
/** Van projekta i van baze, kao prijava na ChatGPT, da ključ ne završi u gitu ni u kopiji baze. */
const FILE = process.env.ASI_DOCS_FILE || join(homedir(), ".mojasistent", "asi-docs.json");

/** Po ID-u naloga. `name` je ime koje ključ ima u ASI Docs-u. */
type Saved = Record<string, { key: string; name: string }>;
type Opened = { key: string; connection: McpConnection | null; tools: DocsTool[]; problem: string; until: number };

const KEEP = 10 * 60_000;
/** Kad ASI Docs ne radi, svaka sledeća poruka ne čeka ponovo. */
const KEEP_PROBLEM = 60_000;
const CONNECT_TIMEOUT = 8000;

// globalThis, da izmena ostane zapamćena i kad se kod u razvoju osveži.
const globalForDocs = globalThis as unknown as { asiDocs?: { opened: Map<string, Opened>; done: Map<string, string[]> } };
const memory = (globalForDocs.asiDocs ??= { opened: new Map(), done: new Map() });
memory.opened.clear(); // posle izmene koda i spisak alata se čita iznova

async function read(): Promise<Saved> {
  try {
    return JSON.parse(await readFile(FILE, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return {};
  }
}

/** Upisuje se u nov fajl pa se zameni, da prekid usred pisanja ne pokvari ključeve. */
async function save(saved: Saved) {
  const temporary = `${FILE}.${randomUUID()}`;
  await mkdir(dirname(FILE), { recursive: true, mode: 0o700 });
  await writeFile(temporary, JSON.stringify(saved, null, 2), { mode: 0o600 });
  await chmod(temporary, 0o600);
  await rename(temporary, FILE);
}

/** Ime koje ključ ima u ASI Docs-u, ili null kad nije povezan. */
export const getDocsName = cache(async (user: Pick<User, "id">): Promise<string | null> => {
  try {
    return (await read())[user.id]?.name ?? null;
  } catch (error) {
    // Od ovoga zavisi meni na svakoj strani, pa pokvaren fajl ne sme da je obori.
    console.error("ASI Docs ključ:", (error as Error).message);
    return null;
  }
});

async function open(key: string): Promise<Opened & { connection: McpConnection }> {
  const stop = AbortSignal.timeout(CONNECT_TIMEOUT);
  try {
    const connection = await connectMcp(MCP_URL, key, stop);
    return { key, connection, tools: readDocsTools(await listMcpTools(connection, stop)), problem: "", until: Date.now() + KEEP };
  } catch (error) {
    if (error instanceof McpError) throw error;
    throw new McpError("down", (error as Error).message);
  }
}

/** Proverava ključ, pa ga čuva. Vraća poruku za korisnika kad ne uspe. */
export async function connectDocs(user: User, key: string): Promise<{ error?: string }> {
  try {
    const opened = await open(key);
    const answer = await callMcpTool(opened.connection, "moja_prava", {}, AbortSignal.timeout(CONNECT_TIMEOUT)).catch(() => null);
    let name = "";
    try {
      name = String(JSON.parse(answer?.text ?? "").ime ?? "");
    } catch {} // bez imena veza i dalje radi
    await save({ ...(await read()), [user.id]: { key, name: name.trim().slice(0, 100) } });
    memory.opened.set(user.id, opened);
    return {};
  } catch (error) {
    if (!(error instanceof McpError)) throw error;
    if (error.reason === "key") return { error: "ASI Docs ne prihvata ovaj ključ. Proveri da li je ceo i da li još važi." };
    console.error("ASI Docs, povezivanje:", error.message);
    return { error: "ASI Docs trenutno ne odgovara. Pokušaj ponovo." };
  }
}

export async function disconnectDocs(user: User) {
  const saved = await read();
  delete saved[user.id];
  await save(saved);
  memory.opened.delete(user.id);
}

const PROBLEMS: Record<McpError["reason"], string> = {
  key: "it no longer accepts the saved key, and the user can connect it again in Podešavanja > Rajka > ASI Docs",
  session: "it does not respond at the moment", down: "it does not respond at the moment", rejected: "it does not respond at the moment",
};

/** Alati i uputstvo, ili null kad nalog nije povezan. Kad ASI Docs ne radi, umesto alata vraća zašto. */
export async function openDocs(user: User): Promise<{ tools: DocsTool[]; about: string; problem: string } | null> {
  const key = (await read().catch((): Saved => ({})))[user.id]?.key;
  if (!key) return null;
  let opened = memory.opened.get(user.id);
  if (!opened || opened.key !== key || opened.until < Date.now()) {
    try {
      opened = await open(key);
    } catch (error) {
      const { reason, message } = error as McpError;
      console.error("ASI Docs:", message);
      opened = { key, connection: null, tools: [], problem: PROBLEMS[reason], until: Date.now() + KEEP_PROBLEM };
    }
    memory.opened.set(user.id, opened);
  }
  return { tools: opened.tools, about: opened.connection?.instructions ?? "", problem: opened.problem };
}

/** Jedan poziv alata, sa ključem naloga koji pita. */
export async function callDocs(user: User, name: string, input: object, stop: AbortSignal): Promise<{ text: string; isError: boolean }> {
  const opened = memory.opened.get(user.id);
  if (!opened?.connection) throw new McpError("down", "Veza nije otvorena.");
  try {
    return await callMcpTool(opened.connection, name, input, stop);
  } catch (error) {
    // Server je u međuvremenu ponovo pokrenut. Poziv nije ni primio, pa sme da se ponovi.
    if (!(error instanceof McpError) || error.reason !== "session") throw error;
    const next = await open(opened.key);
    memory.opened.set(user.id, next);
    return callMcpTool(next.connection, name, input, stop);
  }
}

const MAX_QUESTIONS = 500;

/** Šta je u ASI Docs-u promenjeno uz jedno pitanje, da nov odgovor na njega to ne ponovi. Traje dok radi server. */
export function rememberDocsChange(questionId: string, text: string) {
  memory.done.set(questionId, [...(memory.done.get(questionId) ?? []), text]);
  if (memory.done.size > MAX_QUESTIONS) memory.done.delete(memory.done.keys().next().value!);
}
export const getDocsChanges = (questionIds: string[]): string[] => questionIds.flatMap((id) => memory.done.get(id) ?? []);
