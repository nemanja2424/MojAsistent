import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { cookies } from "next/headers";
import { BACKGROUNDS, readTheme, THEME_COOKIE } from "@/lib/theme";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: { default: "MojAsistent", template: "%s | MojAsistent" },
  description: "Navike i obaveze na jednom mestu.",
  robots: { index: false, follow: false },
};

/** Koliko je sve umanjeno na telefonu, kao zoom u pregledaču. Računar ovo ne gleda. */
const PHONE_ZOOM = 0.8;

const getTheme = async () => readTheme((await cookies()).get(THEME_COOKIE)?.value);

const VIEWPORT: Viewport = {
  width: "device-width",
  initialScale: PHONE_ZOOM,
  // Iste granice: inače bi Chrome umanjenu stranu smatrao nepodešenom za telefon, pa bi uvećavao polje u koje se piše i kasnio na dodir.
  minimumScale: PHONE_ZOOM,
  maximumScale: PHONE_ZOOM,
  viewportFit: "cover",
  // Tastatura na Androidu smanjuje stranicu, pa ne prekriva prozor za unos.
  interactiveWidget: "resizes-content",
};

/** Traka pregledača prati temu. */
export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme();
  const themeColor =
    theme === "system"
      ? (["light", "dark"] as const).map((scheme) => ({ media: `(prefers-color-scheme: ${scheme})`, color: BACKGROUNDS[scheme] }))
      : BACKGROUNDS[theme];
  return { ...VIEWPORT, themeColor };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sr-Latn" data-theme={await getTheme()} className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
