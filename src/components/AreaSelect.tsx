"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { filterHref, type Scope } from "@/lib/scope";
import type { Area } from "@/lib/types";
import ui from "./ui.module.css";

/** Filter po oblasti na strani Plan. */
export function AreaSelect({ areas, selectedId, scope }: { areas: Area[]; selectedId: string | null; scope: Scope }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select
      className={ui.filter}
      aria-label="Oblast"
      title="Prikaži samo jednu oblast"
      aria-busy={pending}
      data-on={selectedId ? "" : undefined}
      value={selectedId ?? ""}
      onChange={(event) => {
        const { value } = event.target;
        start(() => router.replace(filterHref("/plan", scope, { oblast: value || undefined }), { scroll: false }));
      }}
    >
      <option value="">Sve oblasti</option>
      {areas.map((area) => (
        <option key={area.id} value={area.id}>
          {area.name}
        </option>
      ))}
    </select>
  );
}
