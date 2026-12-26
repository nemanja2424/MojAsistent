import type { ComponentType } from "react";

/** Ikona iz biblioteke ili naša. */
export type AppIcon = ComponentType<{ size?: number; "aria-hidden"?: "true" }>;

/** Rajka se menja zamenom ovog fajla u folderu `public`. Boja u njemu nije bitna, a crtež treba da stoji u kvadratu. */
const FILE = "url(/grandma-wink-outline.svg)";
/** Fajl ima prazan rub, pa se crtež malo uveća da popuni ikonu. */
const ZOOM = "107%";

/**
 * Fajl je samo maska, a boja je boja teksta: kao obična slika ostao bi crn na tamnoj temi.
 * Crtež ima više detalja od ostalih ikona, pa je malo veći, a margina mu čuva isto mesto u redu.
 */
export const RajkaIcon: AppIcon = ({ size = 24, "aria-hidden": isHidden }) => {
  const drawn = Math.round((size * 7) / 6);
  const mask = `${FILE} center / ${ZOOM} no-repeat`;
  return (
    <svg
      width={drawn}
      height={drawn}
      style={{ margin: (size - drawn) / 2, backgroundColor: "currentColor", mask, WebkitMask: mask, forcedColorAdjust: "none" }}
      aria-hidden={isHidden}
    />
  );
};
