"use client";

import { ChartColumn, Table2 } from "lucide-react";
import { useState } from "react";
import {
  Bar, BarChart as Plot, CartesianGrid, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps,
} from "recharts";
import { formatValue, type Chart } from "@/lib/visuals";
import ui from "../../ui.module.css";
import chat from "../chat.module.css";
import { SERIES_COLORS } from "./theme";
import styles from "./visuals.module.css";

const compact = new Intl.NumberFormat("sr-Latn-RS", { notation: "compact", maximumFractionDigits: 1 });
const AXIS_WIDTH = 52;
/** Uže od ovoga se natpisi ispod stubića ne čitaju, pa se grafikon pomera u stranu. */
const MIN_GROUP = 48;
const BAR_SPACE = 16;

function Reading({ active, payload, label, unit }: TooltipContentProps & { unit?: string }) {
  if (!active || payload.length === 0) return null;
  return (
    <div className={styles.tooltip}>
      <p>{label}</p>
      <ul>
        {payload.map((entry, index) => (
          <li key={index}>
            <i style={{ background: entry.color }} />
            <strong>{formatValue(typeof entry.value === "number" ? entry.value : null, unit)}</strong>
            {payload.length > 1 && <span>{entry.name}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Label({ x = 0, y = 0, payload, room }: { x?: number; y?: number; payload?: { value: string }; room: number }) {
  const text = String(payload?.value ?? "");
  return (
    <text x={x} y={y + 12} textAnchor="middle" className={styles.axis}>
      <title>{text}</title>
      {text.length > room ? `${text.slice(0, room - 1).trimEnd()}…` : text}
    </text>
  );
}

export function BarChart({ chart: { title, unit, labels, series } }: { chart: Chart }) {
  const [isTable, setIsTable] = useState(false);
  const [width, setWidth] = useState(0);
  // Ključevi su redni brojevi, jer ime serije može da se ponovi ili da sadrži tačku.
  const rows = labels.map((label, index) => ({ label, ...Object.fromEntries(series.map(({ values }, serie) => [`s${serie}`, values[index]])) }));
  const minWidth = AXIS_WIDTH + labels.length * Math.max(MIN_GROUP, series.length * BAR_SPACE + 12);
  const group = (Math.max(width, minWidth) - AXIS_WIDTH) / labels.length;
  const hasNegative = series.some(({ values }) => values.some((value) => value !== null && value < 0));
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
          {series.length > 1 && (
            <ul className={styles.legend}>
              {series.map(({ name }, index) => (
                <li key={index}>
                  <i style={{ background: SERIES_COLORS[index] }} />
                  {name}
                </li>
              ))}
            </ul>
          )}
          <div className={styles.plot}>
            <div style={{ minWidth }}>
              <ResponsiveContainer width="100%" height={240} onResize={setWidth}>
                <Plot data={rows} margin={{ top: 20, right: 4, bottom: 4, left: 0 }} barGap={2} barCategoryGap="18%">
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="label"
                    interval={0}
                    height={24}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border-soft)" }}
                    tick={<Label room={Math.max(4, Math.floor(group / 7))} />}
                  />
                  <YAxis
                    width={AXIS_WIDTH}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                    tickFormatter={(value: number) => compact.format(value)}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--selected)", opacity: 0.6 }}
                    content={(props) => <Reading {...props} unit={unit} />}
                    isAnimationActive={false}
                  />
                  {hasNegative && <ReferenceLine y={0} stroke="var(--border-strong)" />}
                  {series.map(({ name }, index) => (
                    <Bar
                      key={index}
                      dataKey={`s${index}`}
                      name={name}
                      fill={SERIES_COLORS[index]}
                      maxBarSize={24}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    >
                      {series.length === 1 && labels.length <= 8 && (
                        <LabelList
                          dataKey={`s${index}`}
                          position="top"
                          className={styles.value}
                          formatter={(value) => (typeof value === "number" ? compact.format(value) : "")}
                        />
                      )}
                    </Bar>
                  ))}
                </Plot>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </figure>
  );
}
