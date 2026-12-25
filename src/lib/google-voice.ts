import "server-only";
import { db } from "./db";
import { formatCount } from "./format";
import type { User } from "./session";
import { toCyrillic, toSpoken } from "./speech";

// Google glas. Besplatno je milion znakova mesečno, ali samo za Chirp3-HD, a preko toga Google sam naplaćuje.
// Zato se znakovi broje pre slanja, i preko granice se ništa ne šalje.
// Prva odbrana je naša granica iz tabele voice_settings, a druga je STOP_MONTHLY.

// Isti glas na oba jezika. I engleski je Chirp3-HD, pa se broji u isti besplatan milion.
const VOICES = {
  sr: { languageCode: "sr-RS", name: "sr-RS-Chirp3-HD-Achernar" },
  en: { languageCode: "en-US", name: "en-US-Chirp3-HD-Achernar" },
};
/** Koliko Google daje besplatno svakog meseca. */
const FREE_MONTHLY = 1_000_000;
/** Ovde čitanje staje i kad se naš brojač resetuje, da nikad ne dođe do naplate. */
const STOP_MONTHLY = 700_000;
/** Samo ovaj nalog sme da resetuje brojač i menja granicu: Nemanja, prvi nalog, iz migracije 004. */
const RESET_USER_ID = "1";
/** Google obračunava mesec po ovom vremenu. */
const BILLING_ZONE = "America/Los_Angeles";
const TIMEOUT = 15_000;

/** Granica je dostignuta. Poruka je za korisnika. */
export class VoiceLimitError extends Error {}

/**
 * Zauzima znakove u jednom upitu, pa ni dva istovremena čitanja ne mogu da pređu granicu.
 * Od resetovanja se broji kroz sve mesece, a za Google samo tekući.
 */
async function reserve(count: number): Promise<boolean> {
  const { rowCount } = await db().query(
    `WITH target AS (SELECT date_trunc('month', now() AT TIME ZONE $3)::date AS month),
     earlier AS (SELECT coalesce(sum(characters - reset_at), 0)::int AS used
                 FROM voice_usage WHERE month <> (SELECT month FROM target)),
     settings AS (SELECT character_limit FROM voice_settings)
     INSERT INTO voice_usage AS u (month, characters)
     SELECT target.month, $1::int FROM target, earlier, settings WHERE earlier.used + $1::int <= settings.character_limit
     ON CONFLICT (month) DO UPDATE SET characters = u.characters + excluded.characters
       WHERE (SELECT used FROM earlier) + u.characters - u.reset_at + excluded.characters <= (SELECT character_limit FROM settings)
         AND u.characters + excluded.characters <= $2::int`,
    [count, STOP_MONTHLY, BILLING_ZONE],
  );
  return rowCount === 1;
}

type Totals = { used: number; month: number; limit: number };

async function readUsage(): Promise<Totals> {
  const { rows } = await db().query<Totals>(
    `SELECT coalesce(sum(characters - reset_at), 0)::int AS used,
            coalesce(sum(characters) FILTER (WHERE month = date_trunc('month', now() AT TIME ZONE $1)::date), 0)::int AS month,
            (SELECT character_limit FROM voice_settings) AS "limit"
     FROM voice_usage`,
    [BILLING_ZONE],
  );
  return rows[0];
}

/** `used` je od poslednjeg resetovanja, a `month` sve poslato Google-u u ovom mesecu. */
export type VoiceUsage = Totals & { monthLimit: number; monthStop: number };

/** Potrošnja, ili null ako Google glas nije uključen. */
export async function getVoiceUsage(): Promise<VoiceUsage | null> {
  if (!process.env.GOOGLE_TTS_KEY) return null;
  return { ...(await readUsage()), monthLimit: FREE_MONTHLY, monthStop: STOP_MONTHLY };
}

export const canManageVoice = (user: User) => user.id === RESET_USER_ID;

/** Vraća naš brojač na nulu. Ono što je poslato Google-u ostaje zapisano. */
export async function resetVoiceUsage() {
  await db().query("UPDATE voice_usage SET reset_at = characters");
}

/** Menja našu granicu. Vraća poruku ako broj nije dobar. */
export async function saveVoiceLimit(limit: unknown): Promise<string | undefined> {
  if (!Number.isInteger(limit) || Number(limit) < 1 || Number(limit) > STOP_MONTHLY) {
    return `Upiši ceo broj od 1 do ${formatCount(STOP_MONTHLY)}.`;
  }
  await db().query("UPDATE voice_settings SET character_limit = $1", [limit]);
}

/** Pretvara tekst u zvuk (MP3). Vraća null ako u tekstu nema šta da se pročita. */
export async function speakGoogle(text: string, key: string, language: keyof typeof VOICES): Promise<Buffer<ArrayBuffer> | null> {
  const spoken = language === "en" ? text.replace(/\p{Extended_Pictographic}/gu, "").trim() : toCyrillic(toSpoken(text));
  if (!/\p{L}/u.test(spoken)) return null;
  // I neuspelo slanje ostaje ubrojano: bolje da brojač pokaže više nego manje.
  const count = [...spoken].length;
  if (!(await reserve(count))) {
    const { month } = await readUsage();
    throw new VoiceLimitError(
      month + count > STOP_MONTHLY
        ? "Besplatan glas je potrošen za ovaj mesec. Ponovo radi od prvog u mesecu."
        : "Glas je potrošen. Radiće kad Nemanja resetuje brojač ili podigne ograničenje.",
    );
  }
  const response = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    body: JSON.stringify({
      input: { text: spoken },
      voice: VOICES[language],
      audioConfig: { audioEncoding: "MP3" },
    }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) throw new Error(`Google glas: ${response.status} ${(await response.text()).slice(0, 500)}`);
  const { audioContent } = (await response.json()) as { audioContent: string };
  return Buffer.from(audioContent, "base64");
}
