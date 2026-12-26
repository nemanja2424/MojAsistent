// Tekst iz HTML-a, za čitanje sajtova bez Tavily kredita.

export type SitePage = {
  title: string;
  text: string;
  /** Linkovi ka istom sajtu. */
  links: { url: string; text: string }[];
  /** Šta se vidi iz koda strane, a ne iz teksta, npr. da ima korpu. Na engleskom, jer ide modelu. */
  signs: string[];
};

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", ndash: "–", mdash: "—", hellip: "…", bull: "•", euro: "€",
  scaron: "š", Scaron: "Š", bdquo: "„", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", middot: "·",
};
const decode = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,8}));/gi, (whole, decimal, hex, name) => {
    if (name) return NAMED[name] ?? whole;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

const plainText = (html: string) => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const siteOf = (url: URL) => url.hostname.replace(/^www\./, "");

const SHOPS: [RegExp, string][] = [
  [/woocommerce/i, "WooCommerce"], [/cdn\.shopify|shopify\.com/i, "Shopify"], [/prestashop/i, "PrestaShop"], [/magento|mage\//i, "Magento"],
  [/route=checkout|catalog\/view\/theme/i, "OpenCart"],
];
const CART = /add[-_]to[-_]cart|dodaj u korpu|href=["'][^"']*\/(?:korpa|cart|kosarica|checkout)\b/i;

function readSigns(html: string, text: string, url: URL): string[] {
  const shop = SHOPS.find(([pattern]) => pattern.test(html))?.[1];
  const years = [...text.matchAll(/(?:©|copyright)\D{0,40}((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?/gi)].map(([, from, to]) => Number(to ?? from));
  return [
    CART.test(html) ? `has a shopping cart${shop ? ` (${shop})` : ""}` : shop ? `built with ${shop}, but no cart was found on this page` : "no shopping cart found on this page",
    /<meta[^>]+name=["']?viewport/i.test(html) ? "" : "not adapted for phones",
    url.protocol === "http:" ? "no https" : "",
    years.length > 0 ? `copyright year ${Math.max(...years)}` : "",
  ].filter(Boolean);
}

export function readHtml(html: string, address: string): SitePage {
  const base = new URL(address);
  const title = plainText(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").slice(0, 200);
  const links = new Map<string, string>();
  const body = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi, (_, attributes: string, inside: string) => {
      const href = decode(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attributes)?.slice(1).find(Boolean) ?? "").trim();
      const label = plainText(inside);
      const contact = /^(?:mailto|tel):([^?]+)/i.exec(href)?.[1];
      if (contact) return ` ${label} ${label.includes(contact) ? "" : contact} `;
      if (!href || !URL.canParse(href, base)) return ` ${inside} `;
      const url = new URL(href, base);
      if (!/^https?:$/.test(url.protocol)) return ` ${inside} `;
      if (siteOf(url) !== siteOf(base)) return ` ${label} (${url.href}) `;
      url.hash = "";
      if (url.href !== base.href && !links.has(url.href)) links.set(url.href, label);
      return ` ${inside} `;
    })
    .replace(/<h[1-3]\b[^>]*>/gi, "\n# ")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/t[dh]\s*>/gi, " | ")
    .replace(/<(?:br|hr)\b[^>]*>|<\/?(?:p|div|section|article|header|footer|main|nav|ul|ol|table|tr|h[1-6]|address|dl|dt|dd|form)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ");
  const text = decode(body).replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  return { title, text, links: [...links].map(([url, label]) => ({ url, text: label })), signs: readSigns(html, text, base) };
}
