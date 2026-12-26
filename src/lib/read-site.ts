import "server-only";
import { lookup as findAddresses } from "node:dns";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { readHtml, type SitePage } from "./html-text";

// Obične sajtove aplikacija čita sama, bez Tavily kredita. Adresu bira model iz tuđeg teksta,
// pa se otvaraju samo javne adrese: nikad ovaj računar, kućna mreža ni unutrašnje adrese servera.

const PAGE_TIMEOUT = 12_000;
const MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 5;

const inner = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) inner.addSubnet(network, prefix, "ipv4");
// Van 2000::/3 nema javnih IPv6 adresa, a 2002::/16 i 2001::/32 u sebi nose IPv4 adresu.
for (const [network, prefix] of [["::", 3], ["4000::", 2], ["8000::", 1], ["2002::", 16], ["2001::", 32]] as const) inner.addSubnet(network, prefix, "ipv6");

const isPublic = (address: string) => !inner.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");

/** Proverava adresu na koju se veza zaista otvara, pa ni ime koje menja adresu ne može da je zaobiđe. */
const lookup: LookupFunction = (host, options, callback) =>
  findAddresses(host, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "");
    if (addresses.length === 0 || addresses.some(({ address }) => !isPublic(address))) return callback(new Error("Adresa nije javna."), "");
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });

function open(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!/^https?:$/.test(url.protocol) || url.port || url.username || (isIP(host) && !isPublic(host))) {
    return Promise.reject(new Error("Adresa nije dozvoljena."));
  }
  return new Promise((resolve, reject) => {
    (url.protocol === "https:" ? https : http)
      .get(url, {
        lookup, signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; PageReader/1.0)",
          Accept: "text/html,application/xhtml+xml", "Accept-Language": "sr,en;q=0.7", "Accept-Encoding": "gzip, deflate, br",
        },
      }, resolve)
      .on("error", reject);
  });
}

async function readBody(response: IncomingMessage): Promise<Buffer> {
  const encoding = response.headers["content-encoding"];
  const unpack = encoding === "gzip" ? createGunzip() : encoding === "br" ? createBrotliDecompress() : encoding === "deflate" ? createInflate() : null;
  if (unpack) response.on("error", (error) => unpack.destroy(error));
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of unpack ? response.pipe(unpack) : response) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > MAX_BYTES) break;
  }
  response.destroy();
  return Buffer.concat(chunks);
}

/** Stariji domaći sajtovi nisu uvek u UTF-8. */
function decodeBody(body: Buffer, contentType: string): string {
  const name = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.toString("latin1", 0, 4096))?.[1];
  try {
    return new TextDecoder(name ?? "utf-8").decode(body);
  } catch {
    return body.toString("utf8");
  }
}

/** Strana sajta, ili null ako ne može da se otvori ili nije HTML. `url` je adresa na kojoj je završila. */
export async function openPage(address: string, stop: AbortSignal): Promise<(SitePage & { url: string }) | null> {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(PAGE_TIMEOUT)]);
  try {
    let url = new URL(address);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await open(url, signal);
      const { statusCode = 0, headers } = response;
      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        response.destroy();
        url = new URL(headers.location, url);
        continue;
      }
      const type = headers["content-type"] ?? "";
      if (statusCode !== 200 || !/html/i.test(type)) {
        response.destroy();
        return null;
      }
      return { url: url.href, ...readHtml(decodeBody(await readBody(response), type), url.href) };
    }
  } catch {
    stop.throwIfAborted();
  }
  return null;
}
