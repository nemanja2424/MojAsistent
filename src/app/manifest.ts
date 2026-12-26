import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MojAsistent",
    short_name: "MojAsistent",
    description: "Navike i obaveze na jednom mestu.",
    lang: "sr-Latn",
    start_url: "/",
    display: "standalone",
    background_color: "#050505",
    theme_color: "#050505",
    icons: [{ src: "/ikona-512.png", sizes: "512x512", type: "image/png" }],
  };
}
