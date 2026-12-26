"use client";

import { CalendarDays, ClipboardCheck, Ellipsis, History, Newspaper, Repeat, Search, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { RajkaIcon } from "./RajkaIcon";
import styles from "./shell.module.css";

const LINKS = [
  { href: "/", label: "Danas", hint: "Današnje obaveze i navike", Icon: Sun },
  { href: "/plan", label: "Plan", hint: "Sve što dolazi i otvorene odluke", Icon: CalendarDays },
  { href: "/agent", label: "Rajka", hint: "Razgovor sa Rajkom, AI asistentom", Icon: RajkaIcon },
];

/** Iza tri tačkice */
const MORE = [
  { href: "/navike", label: "Navike", hint: "Navike, ova nedelja i istorija", Icon: Repeat },
  { href: "/juce", label: "Jučerašnji izveštaj", hint: "Šta je juče završeno, a šta je ostalo", Icon: Newspaper },
  { href: "/vremeplov", label: "Vremeplov", hint: "Prethodnih 7 dana, i ono što si zaboravio da obeležiš", Icon: History },
  { href: "/nedelja", label: "Pregled nedelje", hint: "Šta je završeno, a šta je ostalo", Icon: ClipboardCheck },
  { href: "/podesavanja", label: "Podešavanja", hint: "Kraj dana, oblasti, odjava", Icon: Settings },
];

/** Koliko prst treba da pređe nadole da zatvori meni. */
const SWIPE = 40;

export function Navigation() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  /** Gde je prst spušten, da se otvoren meni zatvori povlačenjem nadole, i kad pokret krene pored njega. */
  const pressedAt = useRef<number | null>(null);
  const isCurrent = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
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
      {/* Kod Rajke su na tom mestu njeni chatovi. */}
      {pathname !== "/agent" && (
        <div className={styles.tools}>
          <Link
            href="/pretraga"
            aria-label="Pretraga"
            title="Pretraži sve obaveze, odluke i beleške"
            aria-current={current("/pretraga")}
          >
            <Search size={24} aria-hidden="true" />
          </Link>
        </div>
      )}
    </>
  );
}
