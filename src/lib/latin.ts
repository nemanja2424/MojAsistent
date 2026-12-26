const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ђ: "đ", е: "e", ж: "ž", з: "z", и: "i", ј: "j", к: "k", л: "l", љ: "lj", м: "m",
  н: "n", њ: "nj", о: "o", п: "p", р: "r", с: "s", т: "t", ћ: "ć", у: "u", ф: "f", х: "h", ц: "c", ч: "č", џ: "dž", ш: "š",
};

/** Ćirilica u latinicu: ispiše je diktiranje na Androidu, a nekad i AI model ili strana sa interneta. */
export function toLatin(text: string): string {
  return text.normalize("NFC").replace(/\p{Script=Cyrillic}/gu, (letter) => {
    const lower = letter.toLowerCase();
    const latin = CYRILLIC[lower];
    if (!latin) return letter;
    return letter === lower ? latin : latin[0].toUpperCase() + latin.slice(1);
  });
}
