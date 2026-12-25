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
  // Oznaka bi na telefonu prekrila dugme „Danas“. Greške se i dalje prikazuju.
  devIndicators: false,
};

export default nextConfig;
