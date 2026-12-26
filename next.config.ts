import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

// Adrese ovog računara na lokalnoj mreži, da bi telefon mogao da otvori `npm run dev`.
const localAddresses = Object.values(networkInterfaces())
  .flatMap((addresses) => addresses ?? [])
  .filter((address) => address.family === "IPv4" && !address.internal)
  .map((address) => address.address);

const nextConfig: NextConfig = {
  allowedDevOrigins: localAddresses,
  poweredByHeader: false,
  // Nose svoje programe za slike i video, pa se ne spajaju sa ostatkom koda.
  serverExternalPackages: ["@napi-rs/canvas", "ffmpeg-static", "unpdf"],
  // Oznaka bi na telefonu prekrila dugme „Danas“. Greške se i dalje prikazuju.
  devIndicators: false,
  // Koliko sekundi strane spremljene unapred (`preload.ts`) smeju da čekaju. Po prelasku se ionako osveže.
  experimental: { staleTimes: { static: 3600 } },
};

export default nextConfig;
