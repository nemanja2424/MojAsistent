import type { ComponentType } from "react";

/** Ikona iz biblioteke ili naša. */
export type AppIcon = ComponentType<{ size?: number; "aria-hidden"?: "true" }>;

/**
 * Rajka, iz `public/grandma-wink-outline.svg`. Crtež je ovde da bi pratio boju teksta: kao slika bi ostao crn na tamnoj temi.
 * Ima više detalja od ostalih ikona, pa je malo veća, a margina joj čuva isto mesto u redu.
 */
export const RajkaIcon: AppIcon = ({ size = 24, "aria-hidden": isHidden }) => {
  const drawn = Math.round((size * 7) / 6);
  return (
    <svg
      viewBox="3.5 4 89 89"
      width={drawn}
      height={drawn}
      style={{ margin: (size - drawn) / 2 }}
      fill="none"
      stroke="currentColor"
      strokeWidth="3.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={isHidden}
    >
      <path d="M32 76C22 79 17 84 15 92H81C79 84 74 79 64 76" />
      <path d="M37.5 80C23 75 14.5 66 14.5 48C14.5 23 27.5 5 48 5S81.5 23 81.5 48C81.5 66 73 75 58.5 80" />
      <path d="M24.1 38.5C26 23.7 34.4 16.8 48 16.8S70 23.7 71.9 38.5" />
      <path d="M22 28.5Q27 16.5 38 12.4M60 12.8Q70.2 17.3 74.2 28" strokeWidth="2.3" />
      <path d="M18.6 54Q20 64.2 25.6 69.8M77.4 54Q76 64.2 70.4 69.8" strokeWidth="2.25" />
      <path d="M24.1 38.5C32.3 36.9 40.2 31.6 47.2 24.2C54.3 31.9 62.4 35.7 71.9 38.5" strokeWidth="3.1" />
      <path d="M30 29.4Q36.4 26.2 40.7 21.4M55.7 22.7Q60.7 28.1 65.8 30.4" strokeWidth="1.95" />
      <path d="M24.1 38.5C23.4 45.3 24.5 51.8 26.4 57.7C27.9 68.9 36.2 76.8 48.3 78.1C60.3 76.3 68.1 69 69.7 57.7C71.8 51.7 72.6 45.5 71.9 38.5" />
      <path d="M29.3 40.8Q35 38.5 40.2 40.9M55.7 40.8Q61.4 38.2 67.1 40.1" strokeWidth="2.75" />
      <path d="M29 47.3Q34.7 42.9 40.6 47.1Q35 50.8 29 47.3Z" strokeWidth="2.2" />
      <path d="M34.8 45.8V48.1" strokeWidth="2.7" />
      <path d="M55.4 46.1Q61.4 50.5 67.4 45.5" strokeWidth="3.05" />
      <path d="M48.8 43.1Q47 48.7 47.2 52.3" strokeWidth="2.15" />
      <path d="M24.8 49.5L28.5 54.7M71.2 49.5L67.5 54.7M43.4 57.5Q48 55.5 52.6 57.5" strokeWidth="2.8" />
      <path d="M28.5 54.5Q35.8 52.9 43.4 54.7L42.4 60.7Q41.9 63 36 63Q30.1 63 29.3 60Z" strokeWidth="3.35" />
      <path d="M52.6 54.7Q60.2 52.9 67.5 54.5L66.7 60Q65.9 63 60 63Q54.1 63 53.6 60.7Z" strokeWidth="3.35" />
      <path d="M45.3 62.1Q48 64.8 51.5 62" strokeWidth="2.4" />
      <path d="M35.5 65.8Q34 67.4 34.8 69.3M60.5 65.8Q62 67.4 61.2 69.3" strokeWidth="1.95" />
      <path d="M38.6 68.4Q48 73.4 58.3 67.5" strokeWidth="3" />
      <path d="M44.4 74.1Q48.8 75.2 52.9 73.8" strokeWidth="1.8" />
      <path d="M40.4 80.4Q48 77.2 55.6 80.4L53.6 85.2Q48 87.1 42.4 85.2Z" strokeWidth="3.2" />
      <path d="M42.4 84.7L37.8 87.8L43.8 88L48 86.3M53.6 84.7L58.2 87.8L52.2 88L48 86.3" strokeWidth="2.7" />
    </svg>
  );
};
