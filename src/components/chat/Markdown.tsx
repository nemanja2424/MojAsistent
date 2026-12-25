"use client";

import { Check, Copy } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import ui from "../ui.module.css";
import styles from "./chat.module.css";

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

const COMPONENTS: Components = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  table: ({ children }) => (
    <div className={styles.table} tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  // Slika iz odgovora bi pregledač naterala da pozove tuđu adresu.
  img: ({ alt }) => <>{alt}</>,
};
const PLUGINS = [remarkGfm];

/** Rajkin odgovor. HTML iz teksta se ne izvršava, nego se preskače. */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className={styles.markdown}>
      <ReactMarkdown remarkPlugins={PLUGINS} components={COMPONENTS} skipHtml>
        {text}
      </ReactMarkdown>
    </div>
  );
});
