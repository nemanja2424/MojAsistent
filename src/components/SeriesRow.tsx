"use client";

import { Lock } from "lucide-react";
import { stopSeries } from "@/actions/series";
import { describeRule } from "@/lib/repeat";
import type { Series } from "@/lib/types";
import { useAction, useApp } from "./AppProvider";
import { ConfirmButton } from "./fields";
import styles from "./ui.module.css";

export function SeriesRow({ series }: { series: Series }) {
  const { today, user, showToast } = useApp();
  const { pending, run } = useAction();
  const isOwner = series.ownerId === user.id;
  const meta = [describeRule(series, today), series.time, series.areaName, !isOwner && `Dodao ${series.ownerName}`];
  return (
    <li className={`${styles.item} ${styles.archived}`}>
      <div>
        <p className={styles.rowTitle}>{series.title}</p>
        <p className={styles.meta}>
          {meta.filter(Boolean).join(" · ")}
          {series.isPrivate && <Lock size={14} role="img" aria-label="Privatno" />}
        </p>
      </div>
      {isOwner && (
        <ConfirmButton
          label="Prekini"
          confirmLabel="Obriši naredne?"
          hint="Briše otvorene termine posle danas, a završeni ostaju"
          disabled={pending}
          onConfirm={() =>
            run(() => stopSeries(series.id, today), {
              onSuccess: () => showToast({ message: `Više se ne ponavlja: ${series.title}` }),
            })
          }
        />
      )}
    </li>
  );
}
