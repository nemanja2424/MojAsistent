import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MojAsistent",
    short_name: "MojAsistent",
    description: "Navike i obaveze na jednom mestu.",
    lang: "sr-Latn",
    start_url: "/",
    display: "standalone",
    background_color: "#0d1413",
    theme_color: "#0d1413",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
