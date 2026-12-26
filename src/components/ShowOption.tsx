"use client";

import { useEffect } from "react";

const SHOWN_MS = 3000;

/**
 * Kad se strana otvori linkom na jednu opciju, npr. iz Rajkinog odgovora, dovodi je na sredinu ekrana i kratko je označi,
 * a ako je dugme, odmah ga i pritisne. Zato `id` iz APP_LINKS sme da ima samo dugme koje nešto otvara, a ne menja ni briše.
 */
export function ShowOption() {
  useEffect(() => {
    const { hash, pathname, search } = window.location;
    const option = hash ? document.getElementById(hash.slice(1)) : null;
    if (!option) return;
    // Povratak na ovu stranu ili osvežavanje ne otvara isti prozor ponovo.
    window.history.replaceState(null, "", pathname + search);
    option.scrollIntoView({ block: "center" });
    option.dataset.shown = "";
    // Bez čišćenja: u razvoju React dva puta pokreće efekat, a drugi put adresa više nema opciju.
    setTimeout(() => delete option.dataset.shown, SHOWN_MS);
    if (option instanceof HTMLDetailsElement) option.open = true;
    if (option instanceof HTMLButtonElement) option.click();
  }, []);
  return null;
}
