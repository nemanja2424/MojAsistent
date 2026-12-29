"use client";

import { Bell, CalendarDays, ClipboardCheck, Ellipsis, FileStack, History, Newspaper, Repeat, Search, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { DOCS_URL } from "@/lib/docs-info";
import { closeTop } from "./closeTop";
import { EDGE_SWIPE, setEdges } from "./gestures";
import { isAndroidApp, Shell } from "./nativeApp";
import { findPage } from "./pageHistory";
import { preload, useRefreshOnArrival } from "./preload";
import { RajkaIcon } from "./RajkaIcon";
import styles from "./shell.module.css";
import { BACK, FORWARD, useSwipePages } from "./useSwipePages";

const LINKS = [
  { href: "/danas", label: "Danas", hint: "Današnje obaveze i navike", Icon: Sun },
  { href: "/plan", label: "Plan", hint: "Sve što dolazi i otvorene odluke", Icon: CalendarDays },
  { href: "/agent", label: "Rajka", hint: "Razgovor sa Rajkom, AI asistentom", Icon: RajkaIcon },
];

/** Između ovih strana se prelazi povlačenjem prsta, istim redom kao u traci. Rajka je poslednja, jer kod nje povlačenje nalevo otvara chatove. */
const SWIPED = [["/danas"], ["/plan", "/plan/mesec"], ["/agent"]];

/** Iza tri tačkice */
const MORE = [
  { href: "/podsetnici", label: "Podsetnici", hint: "Svi podsetnici, uz obaveze i samostalni", Icon: Bell },
  { href: "/navike", label: "Navike", hint: "Navike, ova nedelja i istorija", Icon: Repeat },
  { href: "/juce", label: "Jučerašnji izveštaj", hint: "Šta je juče završeno, a šta je ostalo", Icon: Newspaper },
  { href: "/vremeplov", label: "Vremeplov", hint: "Prethodnih 7 dana, i ono što si zaboravio da obeležiš", Icon: History },
  { href: "/nedelja", label: "Pregled nedelje", hint: "Šta je završeno, a šta je ostalo", Icon: ClipboardCheck },
  { href: "/podesavanja", label: "Podešavanja", hint: "Nalog, obaveštenja i Rajka", Icon: Settings },
];

/** Prelaz povlačenjem vraća stranu kakva je ostavljena: isti chat, i isti prikaz i filter u Planu. */
function useSwipeNavigation(pathname: string) {
  const router = useRouter();
  const params = useSearchParams();
  const [isGoing, start] = useTransition();
  const [shownPath, showPath] = useOptimistic(pathname);
  const index = SWIPED.findIndex((paths) => paths.includes(pathname));
  const visited = useRef<Record<string, string>>({});

  useEffect(() => {
    if (index !== -1) {
      const kept = new URLSearchParams(params);
      // Mesto na koje je dovela pretraga važi samo jednom.
      kept.delete("poruka");
      kept.delete("rec");
      visited.current[SWIPED[index][0]] = kept.size > 0 ? `${pathname}?${kept}` : pathname;
    }
    // Dugme u traci vodi na početak strane, a povlačenje tamo gde je ostavljena, pa se spremaju oba.
    const others = SWIPED.filter((_, place) => place !== index).flatMap(([href]) => [href, visited.current[href] ?? href]);
    return preload(router, [...new Set(others)]);
  }, [router, index, pathname, params]);
  useRefreshOnArrival(pathname, index !== -1);

  const go = useCallback(
    (href: string) => {
      if (href !== BACK && href !== FORWARD) {
        return start(() => {
          showPath(href);
          router.push(visited.current[href] ?? href);
        });
      }
      const page = findPage(href === BACK ? -1 : 1);
      if (page) return window.history.go(page.steps);
      if (href === FORWARD) return;
      // Otvorena je direktno, npr. iz kartice ili prečice, pa se ide na stranu iznad nje.
      const above = document.querySelector<HTMLAnchorElement>("main [data-back]");
      start(() => router.replace(above ? above.pathname + above.search : "/danas"));
    },
    [router, showPath],
  );
  const findTarget = useCallback(
    (side: 1 | -1) => {
      if (index !== -1) return SWIPED[index + side]?.[0] ?? null;
      // Van tri glavne strane: nadesno samo nazad, a nalevo samo napred. Kad napred nema ničega, strana se ne pomera.
      if (side === -1) return BACK;
      return findPage(1) ? FORWARD : null;
    },
    [index],
  );
  useSwipePages({ findTarget, isGoing, go });
  return shownPath;
}

/**
 * „Nazad“ u Android aplikaciji: prvo zatvara ono što je otvoreno preko strane, pa ide korak unazad, a sa tri glavne strane izlazi.
 * Android i pokret sa desne ivice javlja kao „nazad“, a ovde on vodi samo napred, isto kao povlačenje nalevo.
 */
function useAndroidBack() {
  useEffect(() => {
    if (!isAndroidApp()) return;
    const measure = () => void Shell.getEdges().then(setEdges);
    measure();
    window.addEventListener("resize", measure);
    const listener = Shell.addListener("back", ({ edge }) => {
      if (closeTop()) return;
      const side = edge === "right" ? 1 : -1;
      const isMain = SWIPED.some((paths) => paths.includes(window.location.pathname));
      if (side === -1 && isMain) void Shell.leave();
      else document.dispatchEvent(new CustomEvent(EDGE_SWIPE, { detail: side }));
    });
    return () => {
      window.removeEventListener("resize", measure);
      void listener.then((handle) => handle.remove());
    };
  }, []);
}

const isUnder = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** Koliko prst treba da pređe nadole da zatvori meni. */
const SWIPE = 40;

/** `hasDocs` znači da je nalog povezan sa ASI Docs-om. */
export function Navigation({ hasDocs }: { hasDocs: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  /** U traci je nova strana označena čim se prst pusti. */
  const shownPath = useSwipeNavigation(pathname);
  useAndroidBack();
  const [open, setOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  /** Gde je prst spušten, da se otvoren meni zatvori povlačenjem nadole, i kad pokret krene pored njega. */
  const pressedAt = useRef<number | null>(null);
  const isCurrent = (href: string) => isUnder(shownPath, href);
  const current = (href: string) => (isCurrent(href) ? "page" : undefined);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); // javlja `closeTop` da je nešto zatvoreno
      setOpen(false);
      moreButton.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Prečica na računaru, sa bilo koje strane.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      const field = document.querySelector<HTMLInputElement>("[data-search]");
      if (field) field.select();
      else router.push("/pretraga");
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [router]);

  return (
    <>
      <nav
        className={styles.nav}
        aria-label="Glavna navigacija"
        data-open={open || undefined}
        onPointerDown={(event) => {
          pressedAt.current = open && event.pointerType === "touch" ? event.clientY : null;
        }}
        onPointerMove={(event) => {
          if (pressedAt.current === null || event.clientY - pressedAt.current < SWIPE) return;
          pressedAt.current = null;
          close();
        }}
      >
        {/* Hvata dodir sa strane, pa on samo zatvara meni, a ne pritiska ono ispod. */}
        {open && <div className={styles.backdrop} onClick={close} />}
        {LINKS.map(({ href, label, hint, Icon }) => (
          <Link key={href} href={href} className={styles.link} title={hint} aria-current={current(href)} onClick={close}>
            <Icon size={24} aria-hidden="true" />
            {label}
          </Link>
        ))}
        <button
          ref={moreButton}
          type="button"
          className={styles.link}
          title="Podsetnici, navike, jučerašnji izveštaj, Vremeplov, pregled nedelje i podešavanja"
          aria-expanded={open}
          aria-controls="more-menu"
          aria-current={MORE.some(({ href }) => isCurrent(href)) || undefined}
          onClick={() => setOpen(!open)}
        >
          <Ellipsis size={24} aria-hidden="true" />
          Još
        </button>
        <div id="more-menu" className={styles.menu} hidden={!open}>
          {MORE.map(({ href, label, hint, Icon }) => (
            <Link key={href} href={href} title={hint} aria-current={current(href)} onClick={close}>
              <Icon size={22} aria-hidden="true" />
              {label}
            </Link>
          ))}
          {hasDocs && (
            <a href={DOCS_URL} target="_blank" rel="noreferrer" title="Verzije aplikacija, planovi i dijagrami, u novoj kartici" onClick={close}>
              <FileStack size={22} aria-hidden="true" />
              ASI Docs
            </a>
          )}
        </div>
      </nav>
      {/* Kod Rajke su na tom mestu njeni chatovi, a na strani pretrage je već polje. */}
      {pathname !== "/agent" && pathname !== "/pretraga" && (
        <div className={styles.tools}>
          <Link href="/pretraga" aria-label="Pretraži celu aplikaciju" title="Pretraži celu aplikaciju (Ctrl+K)">
            <Search size={24} aria-hidden="true" />
          </Link>
        </div>
      )}
    </>
  );
}
