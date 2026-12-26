"use client";

import { ChartColumn, Table2 } from "lucide-react";
import { useState } from "react";
import { formatValue, type Chart } from "@/lib/visuals";
import ui from "../../ui.module.css";
import chat from "../chat.module.css";
import { Funnel, Heatmap } from "./grids";
import { Bars, HorizontalBars, Lines, Pie, RadarPlot } from "./plots";
import { SERIES_COLORS } from "./theme";
import styles from "./visuals.module.css";

const PLOTS = { bar: Bars, hbar: HorizontalBars, line: Lines, pie: Pie, radar: RadarPlot, funnel: Funnel, heatmap: Heatmap };

/** Grafikon sa naslovom, legendom i prelaskom na tabelu, isti okvir za sve vrste. */
export function ChartCard({ chart }: { chart: Chart }) {
  const { type, title, unit, labels, series } = chart;
  const [isTable, setIsTable] = useState(false);
  const Plot = PLOTS[type];
  const Icon = isTable ? ChartColumn : Table2;
  const switchLabel = isTable ? "Prikaži grafikon" : "Prikaži tabelu";

  return (
    <figure className={styles.card}>
      <figcaption className={styles.head}>
        <span className={styles.title}>
          {title}
          {unit && <small>{unit}</small>}
        </span>
        <button type="button" className={ui.iconButton} aria-label={switchLabel} title={switchLabel} onClick={() => setIsTable(!isTable)}>
          <Icon size={18} aria-hidden="true" />
        </button>
      </figcaption>
      {isTable ? (
        <div className={chat.table} tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th aria-label="Stavka" />
                {series.map(({ name }, index) => (
                  <th key={index} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((label, index) => (
                <tr key={index}>
                  <th scope="row">{label}</th>
                  {series.map(({ values }, serie) => (
                    <td key={serie}>{formatValue(values[index], unit)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {series.length > 1 && type !== "heatmap" && (
            <ul className={styles.legend}>
              {series.map(({ name }, index) => (
                <li key={index}>
                  <i style={{ background: SERIES_COLORS[index] }} />
                  {name}
                </li>
              ))}
            </ul>
          )}
          <Plot chart={chart} />
        </>
      )}
    </figure>
  );
}
