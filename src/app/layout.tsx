import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: { default: "MojAsistent", template: "%s | MojAsistent" },
  description: "Navike i obaveze na jednom mestu.",
  robots: { index: false, follow: false },
};

/** Koliko je sve umanjeno na telefonu, kao zoom u pregledaču. Računar ovo ne gleda. */
const PHONE_ZOOM = 0.8;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: PHONE_ZOOM,
  // Iste granice: inače bi Chrome umanjenu stranu smatrao nepodešenom za telefon, pa bi uvećavao polje u koje se piše i kasnio na dodir.
  minimumScale: PHONE_ZOOM,
  maximumScale: PHONE_ZOOM,
  themeColor: "#050505",
  viewportFit: "cover",
  // Tastatura na Androidu smanjuje stranicu, pa ne prekriva prozor za unos.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sr-Latn" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
