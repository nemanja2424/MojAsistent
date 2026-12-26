"use client";

import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { toAppLink } from "@/lib/app-guide";
import { splitByRefs, type RefGroup } from "@/lib/planner-refs";
import ui from "../ui.module.css";
import styles from "./chat.module.css";
import { RefLink, usePlannerRefs } from "./PlannerRefs";

/** Preko http-a na lokalnoj mreži nema navigator.clipboard, pa tu radi stariji način. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.readOnly = true; // da se ne otvori tastatura
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    const isCopied = document.execCommand("copy");
    field.remove();
    return isCopied;
  }
}

export function CopyButton({ label, getText }: { label: string; getText: () => string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  const text = { idle: label, copied: "Kopirano", failed: "Kopiranje nije uspelo" }[state];
  return (
    <button
      type="button"
      className={ui.iconButton}
      aria-label={text}
      title={text}
      onClick={async () => setState((await copyText(getText())) ? "copied" : "failed")}
    >
      {state === "copied" ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
    </button>
  );
}

function CodeBlock({ children }: { children?: React.ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  return (
    <div className={styles.code}>
      <CopyButton label="Kopiraj kod" getText={() => ref.current?.textContent?.trimEnd() ?? ""} />
      <pre ref={ref} tabIndex={0}>
        {children}
      </pre>
    </div>
  );
}

const REF_LINK = "#obaveza-";

type TextNode = { type: "text"; value: string };
type TreeNode = { type: string; tagName?: string; value?: string; properties?: object; children?: TreeNode[] };

/** Nazive obaveza u tekstu pretvara u linkove koje niže crta `Anchor`. Kod i pravi linkovi ostaju kakvi jesu. */
const linkRefs = (groups: RefGroup[]) => () => (tree: TreeNode) => {
  const toNode = (value: string): TextNode => ({ type: "text", value });
  const visit = (node: TreeNode) => {
    if (!node.children || ["a", "code", "pre"].includes(node.tagName ?? "")) return;
    node.children = node.children.flatMap((child): TreeNode[] => {
      if (child.type !== "text" || !child.value) {
        visit(child);
        return [child];
      }
      return splitByRefs(child.value, groups).map(({ text, groups: named }) =>
        named.length > 0
          ? { type: "element", tagName: "a", properties: { href: `${REF_LINK}${named.map((group) => groups.indexOf(group)).join("-")}` }, children: [toNode(text)] }
          : toNode(text),
      );
    });
  };
  visit(tree);
};

/** Strane koje umeju da vrate na chat iz kog su otvorene. */
const KNOWS_CHAT = ["/podesavanja/rajka", "/agent/pomoc"];

/** Link na stranu ili opciju u aplikaciji. Izmišljena adresa ostaje običan tekst. */
function AppLink({ href, children }: { href: string; children?: React.ReactNode }) {
  const chatId = useSearchParams().get("chat");
  const known = toAppLink(href);
  if (!known) return <>{children}</>;
  const [path, option] = known.split("#");
  const query = chatId && KNOWS_CHAT.includes(path) ? `?chat=${chatId}` : "";
  return <Link href={`${path}${query}${option ? `#${option}` : ""}`}>{children}</Link>;
}

function Anchor({ href, children }: { href?: string; children?: React.ReactNode }) {
  const { groups } = usePlannerRefs();
  const named = href?.startsWith(REF_LINK) ? href.slice(REF_LINK.length).split("-").flatMap((index) => groups[Number(index)] ?? []) : [];
  if (named.length > 0) return <RefLink groups={named}>{children}</RefLink>;
  if (href && /^\/(?!\/)/.test(href)) return <AppLink href={href}>{children}</AppLink>;
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

const COMPONENTS: Components = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  table: ({ children }) => (
    <div className={styles.table} tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
  a: ({ href, children }) => <Anchor href={href}>{children}</Anchor>,
  // Slika iz odgovora bi pregledač naterala da pozove tuđu adresu.
  img: ({ alt }) => <>{alt}</>,
};
const PLUGINS = [remarkGfm];

/** Rajkin odgovor. HTML iz teksta se ne izvršava, nego se preskače. */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const { groups } = usePlannerRefs();
  const linking = useMemo(() => (groups.length > 0 ? [linkRefs(groups)] : []), [groups]);
  return (
    <div className={styles.markdown}>
      <ReactMarkdown remarkPlugins={PLUGINS} rehypePlugins={linking} components={COMPONENTS} skipHtml>
        {text}
      </ReactMarkdown>
    </div>
  );
});
