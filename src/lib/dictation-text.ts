const OPENS_SENTENCE = /(^|[.!?…]\s*|\n\s*)$/;

/** Ubacuje izgovoren tekst između onoga što već piše. Prepoznavanje govora ne zna šta stoji pre i posle, pa razmak i veliko slovo idu odavde. */
export function placeSpoken(before: string, spoken: string, after: string): { text: string; caret: number } {
  const words = spoken.replace(/\s+/g, " ").trim();
  if (!words) return { text: before + after, caret: before.length };
  const shown = OPENS_SENTENCE.test(before) ? words[0].toUpperCase() + words.slice(1) : words;
  const start = before + (before === "" || /[\s("„]$/.test(before) ? "" : " ") + shown;
  return { text: start + (after === "" || /^[\s.,;:!?)“]/.test(after) ? "" : " ") + after, caret: start.length };
}
