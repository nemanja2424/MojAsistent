import "server-only";
import { randomInt } from "node:crypto";
import { hashToken } from "./session";

export const INVITE_DAYS = 7;

// Bez znakova koji liče jedni na druge (0/O, 1/I/L).
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LENGTH = 10;

/** Kod oblika "ABCDE-23456". Prikazuje se samo jednom, a u bazi je njegov heš. */
export function createInviteCode(): string {
  const letters = Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${letters.slice(0, LENGTH / 2)}-${letters.slice(LENGTH / 2)}`;
}

export const hashInviteCode = (code: string) => hashToken(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));
