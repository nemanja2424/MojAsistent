"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { discardIncognito } from "@/actions/chats";
import { useApp } from "../AppProvider";

/** Otvoren inkognito chat na ovoj kartici. Nema ga u listi, pa se samo odavde zna gde je. */
const KEY = "rajka-inkognito";

/**
 * Pamti otvoren inkognito chat. Odlazak na drugu stranu ga ne briše: povratak kod Rajke (`isReturn`, adresa bez izabranog chata) vodi u njega.
 * Briše se kad se otvori drugi chat ili započne nov.
 */
export function useIncognito(chatId: string | null, isReturn: boolean, isMissing: boolean) {
  const router = useRouter();
  const { showToast } = useApp();

  const discard = useCallback(() => {
    const id = sessionStorage.getItem(KEY);
    if (!id) return;
    sessionStorage.removeItem(KEY);
    // Ako zahtev ne prođe, chat ionako briše server posle nekoliko sati.
    discardIncognito(id).catch(() => {});
    showToast({ message: "Inkognito chat je obrisan." });
  }, [showToast]);

  useEffect(() => {
    const id = sessionStorage.getItem(KEY);
    if (!id) return;
    if (isReturn) router.replace(`/agent?chat=${id}`, { scroll: false });
    else if (chatId !== id) discard();
    else if (isMissing) sessionStorage.removeItem(KEY);
  }, [chatId, isReturn, isMissing, router, discard]);

  return {
    discard,
    remember: (id: string) => sessionStorage.setItem(KEY, id),
    forget: () => sessionStorage.removeItem(KEY),
  };
}
