/** Izgled se bira za svaki uređaj posebno, pa je u kolačiću, a ne u bazi. */
export const THEMES = [
  { value: "dark", label: "Tamna" },
  { value: "light", label: "Svetla" },
  { value: "system", label: "Kao uređaj" },
] as const;
export type Theme = (typeof THEMES)[number]["value"];

export const THEME_COOKIE = "mojasistent_tema";

/** Iste vrednosti kao `--background` u globals.css, za traku pregledača. */
export const BACKGROUNDS = { dark: "#050505", light: "#faf7f0" };

export const isTheme = (value: unknown): value is Theme => THEMES.some((theme) => theme.value === value);
export const readTheme = (value: string | undefined): Theme => (isTheme(value) ? value : "dark");
