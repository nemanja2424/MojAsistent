"use client";

import { useEffect } from "react";

const SHOWN_MS = 3000;

/** Kad se strana otvori linkom na jednu opciju, npr. iz Rajkinog odgovora, dovodi je na sredinu ekrana i kratko je označi. */
export function ShowOption() {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    const option = id ? document.getElementById(id) : null;
    if (!option) return;
    if (option instanceof HTMLDetailsElement) option.open = true;
    option.scrollIntoView({ block: "center" });
    option.dataset.shown = "";
    const timer = setTimeout(() => delete option.dataset.shown, SHOWN_MS);
    return () => {
      clearTimeout(timer);
      delete option.dataset.shown;
    };
  }, []);
  return null;
}
