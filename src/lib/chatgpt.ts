import "server-only";
import { createHash, createPublicKey, randomBytes, randomUUID, verify, type JsonWebKey } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { MODELS, type ChatModel } from "./chat-models";
import { MEDIA_LIMITS } from "./chat-memory";
import { RajkaError, ToolsError } from "./rajka-error";

// Prijava po uputstvu https://developers.openai.com/siwc/token-sharing-open-source

const ISSUER = "https://auth.openai.com";
const API_URL = "https://api.openai.com/v1";
const NEW_CLIENT = "dynamic_agent_client";
const PLAN_SCOPE = "chatgpt.tokens.use.direct";
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
/** OpenAI posle prve prijave dozvoljava da se promeni samo port. */
const CALLBACK_PATH = "/api/chatgpt/povratak";
const SIGN_IN_MINUTES = 15;

/** Van projekta, u folderu naloga koji pokreće server, da ne završi u gitu ni u kopiji baze. */
const FILE = process.env.CHATGPT_FILE || join(homedir(), ".mojasistent", "chatgpt.json");

/** Registracija kod OpenAI-ja ostaje i posle prekida veze, da se isti nalog poveže bez nove. */
type Registration = { clientId: string; subject: string; email: string };
type Tokens = { access: string; refresh: string; id: string; expiresAt: number };
type Saved = { hostId: string; registration: Registration | null; tokens: Tokens | null };

type SignIn = { origin: string; redirectUri: string; verifier: string; nonce: string; registration: Registration | null; expiresAt: number };
type Models = { list: ChatModel[]; error: string; until: number };

// globalThis, da prijavu u toku ne izgubi osvežavanje koda u razvoju.
const globalForChatGpt = globalThis as unknown as {
  chatGpt?: { signIns: Map<string, SignIn>; refreshing: Promise<string> | null; catalog: Models | null };
};
const memory = (globalForChatGpt.chatGpt ??= { signIns: new Map(), refreshing: null, catalog: null });
memory.catalog = null; // posle izmene koda i spisak modela pravi se iznova

async function read(): Promise<Saved> {
  try {
    return JSON.parse(await readFile(FILE, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { hostId: `urn:uuid:${randomUUID()}`, registration: null, tokens: null };
  }
}

/** Upisuje se u nov fajl pa se zameni, da prekid usred pisanja ne pokvari prijavu. */
async function save(saved: Saved) {
  const temporary = `${FILE}.${randomUUID()}`;
  await mkdir(dirname(FILE), { recursive: true, mode: 0o700 });
  await writeFile(temporary, JSON.stringify(saved, null, 2), { mode: 0o600 });
  await chmod(temporary, 0o600);
  await rename(temporary, FILE);
}

export type ChatGptStatus = { isConnected: boolean; email: string | null };

export async function getChatGptStatus(): Promise<ChatGptStatus> {
  const { registration, tokens } = await read();
  return { isConnected: tokens !== null, email: registration?.email ?? null };
}

// --- prijava ---

const random = () => randomBytes(32).toString("base64url");

/** Adresa OpenAI prijave. `origin` je adresa na kojoj je aplikacija otvorena, i na nju se posle vraća. */
export async function startSignIn(origin: string, useSavedAccount: boolean): Promise<string> {
  const saved = await read();
  await save(saved); // oznaka računara mora da ostane ista i posle prve prijave
  const registration = useSavedAccount ? saved.registration : null;
  const redirectUri = `http://127.0.0.1:${new URL(origin).port || "80"}${CALLBACK_PATH}`;
  const [state, nonce, verifier] = [random(), random(), random()];
  for (const [key, { expiresAt }] of memory.signIns) if (expiresAt < Date.now()) memory.signIns.delete(key);
  memory.signIns.set(state, { origin, redirectUri, verifier, nonce, registration, expiresAt: Date.now() + SIGN_IN_MINUTES * 60_000 });
  const query = new URLSearchParams({
    client_id: registration?.clientId ?? NEW_CLIENT,
    ...(registration ? { login_hint: registration.email } : { agent_name_hint: "MojAsistent" }),
    ext_agent_host_id: saved.hostId,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: SCOPES,
    resource: API_URL,
    state,
    nonce,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  return `${ISSUER}/api/accounts/authorize?${query}`;
}

/** Prijava nije uspela. Poruka je za korisnika. */
export class SignInError extends Error {
  constructor(message: string, readonly origin: string | null = null) {
    super(message);
  }
}

type TokenResponse = { access_token: string; refresh_token: string; id_token?: string; expires_in: number; scope?: string };

/** Šalje zahtev za propusnicu. Vraća i kod greške, jer od njega zavisi da li prijava još važi. */
async function requestTokens(fields: Record<string, string>): Promise<TokenResponse | { errorCode: string }> {
  const response = await fetch(`${ISSUER}/api/accounts/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({ ...fields, resource: API_URL }),
    signal: AbortSignal.timeout(20_000),
  });
  if (response.ok) return response.json();
  const { error } = await response.json().catch(() => ({ error: "" }));
  const errorCode = String((typeof error === "object" ? error?.code : error) || response.status);
  console.error(`ChatGPT prijava: ${response.status} ${errorCode}`);
  return { errorCode };
}

type Identity = { sub: string; email?: string };

async function readIdentity(idToken: string, clientId: string, nonce: string): Promise<Identity> {
  const [header, payload, signature] = idToken.split(".");
  const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  const { alg, kid } = decode(header);
  const response = await fetch(`${ISSUER}/.well-known/jwks.json`, { signal: AbortSignal.timeout(20_000) });
  const { keys } = (await response.json()) as { keys: (JsonWebKey & { kid: string })[] };
  const key = keys.find((candidate) => candidate.kid === kid);
  if (alg !== "RS256" || !key) throw new Error("Nepoznat potpis prijave.");
  const isSigned = verify(
    "RSA-SHA256", Buffer.from(`${header}.${payload}`), createPublicKey({ key, format: "jwk" }), Buffer.from(signature, "base64url"),
  );
  const claims = decode(payload);
  const isForUs = [claims.aud].flat().includes(clientId) && claims.iss === ISSUER && claims.nonce === nonce;
  if (!isSigned || !isForUs || !(claims.exp > Date.now() / 1000 - 5) || !claims.sub) throw new Error("Neispravna prijava.");
  return claims;
}

const toTokens = (response: TokenResponse, idToken: string): Tokens => ({
  access: response.access_token,
  refresh: response.refresh_token,
  id: idToken,
  expiresAt: Date.now() + response.expires_in * 1000,
});

/** Završava prijavu iz adrese na koju je OpenAI vratio pregledač. Vraća adresu aplikacije. */
export async function finishSignIn(query: URLSearchParams): Promise<string> {
  const state = query.get("state") ?? "";
  const signIn = memory.signIns.get(state);
  memory.signIns.delete(state);
  if (!signIn || signIn.expiresAt < Date.now()) throw new SignInError("Ova prijava više ne važi. Pokreni je ponovo.");
  const { origin, redirectUri, verifier, nonce, registration } = signIn;
  const fail = (message: string) => new SignInError(message, origin);
  if (query.get("error") === "access_denied") throw fail("Pristup nije dozvoljen, pa ChatGPT nije povezan.");
  const code = query.get("code");
  const returnedId = query.get("client_id");
  const clientId = registration?.clientId ?? returnedId;
  const isOtherIssuer = query.has("iss") && query.get("iss") !== ISSUER;
  if (query.has("error") || !code || !clientId || isOtherIssuer || (returnedId && returnedId !== clientId)) {
    console.error(`ChatGPT prijava: ${query.get("error") ?? "nepotpun odgovor"}`);
    throw fail("OpenAI nije završio prijavu. Pokreni je ponovo.");
  }

  let response: Awaited<ReturnType<typeof requestTokens>>;
  let identity: Identity;
  try {
    response = await requestTokens({
      grant_type: "authorization_code", client_id: clientId, code, code_verifier: verifier, redirect_uri: redirectUri,
    });
    if ("errorCode" in response) throw new Error(response.errorCode);
    identity = await readIdentity(response.id_token ?? "", clientId, nonce);
  } catch (error) {
    console.error("ChatGPT prijava:", error);
    throw fail("Prijava kod OpenAI-ja nije uspela. Pokreni je ponovo.");
  }
  if (registration && registration.subject !== identity.sub) throw fail("Ovo je drugi ChatGPT nalog. Izaberi „Poveži drugi nalog“.");
  if (!response.scope?.split(" ").includes(PLAN_SCOPE)) {
    throw fail("Prijava je uspela, ali korišćenje pretplate nije dozvoljeno. Pokreni je ponovo i dozvoli ga.");
  }
  await save({
    hostId: (await read()).hostId,
    registration: { clientId, subject: identity.sub, email: identity.email ?? "" },
    tokens: toTokens(response, response.id_token!),
  });
  memory.catalog = null;
  return origin;
}

export async function disconnectChatGpt() {
  const saved = await read();
  await save({ ...saved, tokens: null });
  memory.catalog = null;
  if (!saved.tokens || !saved.registration) return;
  await fetch(`${ISSUER}/api/accounts/oauth/revoke`, {
    method: "POST",
    body: new URLSearchParams({ token: saved.tokens.refresh, token_type_hint: "refresh_token", client_id: saved.registration.clientId }),
    signal: AbortSignal.timeout(10_000),
  }).catch((error) => console.error("ChatGPT odjava:", error));
}

// --- propusnica ---

const RECONNECT = "Prijava na ChatGPT više ne važi. Poveži ga ponovo u Podešavanjima.";
const UNAVAILABLE = "ChatGPT trenutno ne odgovara. Pokušaj ponovo ili izaberi drugi model.";
const EXPIRED_CODES = [
  "invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused",
];

async function refresh(): Promise<string> {
  const saved = await read();
  if (!saved.tokens || !saved.registration) throw new RajkaError(RECONNECT);
  const response = await requestTokens({
    grant_type: "refresh_token", client_id: saved.registration.clientId, refresh_token: saved.tokens.refresh,
  }).catch((error) => {
    console.error("ChatGPT prijava:", error);
    throw new RajkaError(UNAVAILABLE);
  });
  // Ako je veza u međuvremenu prekinuta ili ponovo uspostavljena, važi ono što je sada upisano.
  const current = await read();
  if (current.tokens?.refresh !== saved.tokens.refresh) {
    if (current.tokens) return current.tokens.access;
    throw new RajkaError(RECONNECT);
  }
  if ("errorCode" in response) {
    if (!EXPIRED_CODES.includes(response.errorCode)) throw new RajkaError(UNAVAILABLE);
    await save({ ...saved, tokens: null });
    throw new RajkaError(RECONNECT);
  }
  await save({ ...saved, tokens: toTokens(response, response.id_token ?? saved.tokens.id) });
  return response.access_token;
}

/** Svako obnavljanje menja propusnicu, pa dva ne smeju da idu istovremeno. */
const refreshOnce = () => (memory.refreshing ??= refresh().finally(() => (memory.refreshing = null)));

async function getAccess(): Promise<string> {
  const { tokens } = await read();
  if (!tokens) throw new RajkaError(RECONNECT);
  return tokens.expiresAt - Date.now() > 2 * 60_000 ? tokens.access : refreshOnce();
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const attempt = (access: string) =>
    fetch(`${API_URL}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${access}` } });
  const response = await attempt(await getAccess());
  if (response.status !== 401) return response;
  await response.body?.cancel();
  return attempt(await refreshOnce());
}

// --- modeli i pitanja ---

type CatalogModel = {
  slug: string;
  display_name: string;
  visibility: string;
  default_reasoning_level?: string;
  supported_reasoning_levels?: { effort: string }[];
  input_modalities?: string[];
  context_window?: number;
};

// Uz svako pitanje ide ceo razgovor, pa skuplji modeli imaju manju granicu. Cene su na https://learn.chatgpt.com/docs/pricing
const CONTEXT_LIMITS: Record<string, number> = { luna: 250_000, terra: 250_000, sol: 200_000, astra: 120_000 };
/** Za GPT-5 i za nove modele dok im se ne odredi granica. */
const OTHER_CONTEXT_LIMIT = 120_000;
/** Mesto za uputstvo i odgovor. */
const CONTEXT_RESERVE = 20_000;

function getContextLimit({ slug, context_window = Infinity }: CatalogModel): number {
  const family = /^gpt-6[\d.]*-([a-z]+)$/.exec(slug)?.[1] ?? "";
  return Math.min(CONTEXT_LIMITS[family] ?? OTHER_CONTEXT_LIMIT, context_window - CONTEXT_RESERVE);
}

/** Nivoi koji pokreću više agenata ili dug samostalan rad u Codex-u, pa u chatu nemaju smisla. */
const AGENT_EFFORTS = ["ultra", "persistent"];

/** Po čemu se razlikuju, ukratko po opisima koje daje OpenAI. Nova vrsta je bez opisa. */
const ABOUT: Record<string, string> = { astra: "Najsposobniji", sol: "Brz, za svaki dan", terra: "Dobar sa slikama", luna: "Najlakši" };

function toChatModel(model: CatalogModel): ChatModel {
  const { slug, display_name, default_reasoning_level = "", supported_reasoning_levels = [], input_modalities } = model;
  const levels = supported_reasoning_levels.map(({ effort }) => effort).filter((effort) => !AGENT_EFFORTS.includes(effort));
  const name = display_name.replace(/^(GPT-[\d.]+)-/, "$1 ");
  const seesImages = input_modalities?.includes("image") ?? true;
  return {
    id: `gpt:${slug}`,
    provider: "chatgpt",
    label: name,
    name,
    apiName: slug,
    about: seesImages ? (ABOUT[slug.split("-").at(-1)!] ?? "") : "Samo tekst",
    isUnreliable: false,
    media: { image: seesImages ? MEDIA_LIMITS.image : 0, video: 0 },
    contextLimit: getContextLimit(model),
    ...(levels.length > 0 && {
      reasoning: { levels, initial: levels.includes(default_reasoning_level) ? default_reasoning_level : levels[0] },
    }),
  };
}

/** Izabrani model, ili null ako više nije dostupan. */
export async function findAvailableModel(id: unknown): Promise<ChatModel | null> {
  const isGpt = typeof id === "string" && id.startsWith("gpt:");
  const models = isGpt ? (await getChatGptModels()).list : MODELS;
  return models.find((model) => model.id === id) ?? null;
}

/** Modeli iz povezane pretplate. Pamte se pola sata, a posle greške minut. */
export async function getChatGptModels(): Promise<{ list: ChatModel[]; error: string }> {
  if (!(await getChatGptStatus()).isConnected) return { list: [], error: "" };
  if (memory.catalog && memory.catalog.until > Date.now()) return memory.catalog;
  try {
    const response = await send("/models", { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`${response.status} ${(await response.text()).slice(0, 300)}`);
    const { models } = (await response.json()) as { models: CatalogModel[] };
    const list = models.filter(({ visibility }) => visibility === "list").map(toChatModel);
    memory.catalog = { list, error: "", until: Date.now() + 30 * 60_000 };
  } catch (error) {
    console.error("ChatGPT modeli:", error);
    const message = error instanceof RajkaError ? error.message : "ChatGPT modeli trenutno ne mogu da se učitaju.";
    const list = memory.catalog?.list ?? [];
    memory.catalog = { list, error: list.length > 0 ? "" : message, until: Date.now() + 60_000 };
  }
  return memory.catalog;
}

/** Greška iz odgovora ili iz događaja, na našem jeziku. */
export function toChatGptError(model: ChatModel, status: number, code: string): RajkaError {
  if (["subscription_sharing_usage_limit_exceeded", "rate_limit_exceeded"].includes(code) || status === 429) {
    return new RajkaError("Potrošena je ChatGPT kvota ili granica za ovu aplikaciju. Sačekaj da se obnovi ili izaberi drugi model.");
  }
  if (code === "subscription_sharing_user_not_eligible") return new RajkaError("Ova ChatGPT pretplata ne može da se koristi u aplikaciji.");
  if (code === "context_length_exceeded" || status === 413) return new RajkaError(`Razgovor je predugačak za ${model.label}. Počni nov chat.`);
  if (code === "subscription_sharing_invalid_user" || status === 401) return new RajkaError(RECONNECT);
  if (status === 403) return new RajkaError("OpenAI nije dozvolio ovo pitanje preko pretplate. Izaberi drugi model.");
  if (code === "model_not_found" || status === 404) return new RajkaError(`Model ${model.label} trenutno nije dostupan. Izaberi drugi model.`);
  if (status === 400) return new RajkaError(`Model ${model.label} ne prihvata ovakvo pitanje. Izaberi drugi model.`);
  return new RajkaError(UNAVAILABLE);
}

export async function askChatGpt(model: ChatModel, body: Record<string, unknown>, signal: AbortSignal): Promise<Response> {
  const response = await send("/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ ...body, model: model.apiName, store: false, stream: true }),
    signal,
  });
  if (response.ok) return response;
  const reason = await response.text();
  console.error(`ChatGPT (${model.label}): ${response.status} ${reason.slice(0, 500)}`);
  let code = "";
  try {
    code = JSON.parse(reason).error?.code ?? "";
  } catch {} // greška ne mora da bude JSON
  if (body.tools && response.status === 400 && (code === "subscription_sharing_unsupported_capability" || /web_search|tools|namespace|include/.test(reason))) {
    throw new ToolsError(`OpenAI ne dozvoljava pretragu interneta za ${model.label} preko ove pretplate. Isključi globus ili izaberi drugi model.`);
  }
  throw toChatGptError(model, response.status, code);
}
