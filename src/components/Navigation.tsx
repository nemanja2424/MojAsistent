"use client";

import { CalendarDays, ClipboardCheck, Ellipsis, History, Newspaper, Repeat, Search, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { RajkaIcon } from "./RajkaIcon";
import styles from "./shell.module.css";
import { useSwipePages } from "./useSwipePages";

const LINKS = [
  { href: "/danas", label: "Danas", hint: "Današnje obaveze i navike", Icon: Sun },
  { href: "/plan", label: "Plan", hint: "Sve što dolazi i otvorene odluke", Icon: CalendarDays },
  { href: "/agent", label: "Rajka", hint: "Razgovor sa Rajkom, AI asistentom", Icon: RajkaIcon },
];

/** Između ovih strana se prelazi povlačenjem prsta, istim redom kao u traci. Rajka je poslednja, jer kod nje povlačenje nalevo otvara chatove. */
const SWIPED = [["/danas"], ["/plan", "/plan/mesec"], ["/agent"]];

/** Iza tri tačkice */
const MORE = [
  { href: "/navike", label: "Navike", hint: "Navike, ova nedelja i istorija", Icon: Repeat },
  { href: "/juce", label: "Jučerašnji izveštaj", hint: "Šta je juče završeno, a šta je ostalo", Icon: Newspaper },
  { href: "/vremeplov", label: "Vremeplov", hint: "Prethodnih 7 dana, i ono što si zaboravio da obeležiš", Icon: History },
  { href: "/nedelja", label: "Pregled nedelje", hint: "Šta je završeno, a šta je ostalo", Icon: ClipboardCheck },
  { href: "/podesavanja", label: "Podešavanja", hint: "Nalog, oblasti i Rajka", Icon: Settings },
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
    if (index === -1) return;
    const kept = new URLSearchParams(params);
    // Mesto na koje je dovela pretraga važi samo jednom.
    kept.delete("poruka");
    kept.delete("rec");
    visited.current[SWIPED[index][0]] = kept.size > 0 ? `${pathname}?${kept}` : pathname;
  }, [index, pathname, params]);

  const go = useCallback(
    (href: string) =>
      start(() => {
        showPath(href);
        router.push(visited.current[href] ?? href);
      }),
    [router, showPath],
  );
  useSwipePages({
    previous: SWIPED[index - 1]?.[0] ?? null,
    next: index === -1 ? null : (SWIPED[index + 1]?.[0] ?? null),
    isGoing,
    go,
  });
  return shownPath;
}

/** Koliko prst treba da pređe nadole da zatvori meni. */
const SWIPE = 40;

export function Navigation() {
  const pathname = usePathname();
  const router = useRouter();
  /** U traci je nova strana označena čim se prst pusti. */
  const shownPath = useSwipeNavigation(pathname);
  const [open, setOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  /** Gde je prst spušten, da se otvoren meni zatvori povlačenjem nadole, i kad pokret krene pored njega. */
  const pressedAt = useRef<number | null>(null);
  const isCurrent = (href: string) => shownPath === href || shownPath.startsWith(`${href}/`);
  const current = (href: string) => (isCurrent(href) ? "page" : undefined);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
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
          title="Navike, jučerašnji izveštaj, Vremeplov, pregled nedelje i podešavanja"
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
