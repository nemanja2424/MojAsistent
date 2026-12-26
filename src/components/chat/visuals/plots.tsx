"use client";

import { useState } from "react";
import {
  Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, Pie as Slices, PieChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar,
  RadarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps,
} from "recharts";
import { formatPercent, formatValue, type Chart } from "@/lib/visuals";
import { SERIES_COLORS } from "./theme";
import styles from "./visuals.module.css";

export type PlotProps = { chart: Chart };

const compact = new Intl.NumberFormat("sr-Latn-RS", { notation: "compact", maximumFractionDigits: 1 });
const shortValue = (value: unknown) => (typeof value === "number" ? compact.format(value) : "");

const AXIS_WIDTH = 52;
const AXIS_TEXT = { fill: "var(--text-muted)", fontSize: 12 };
const LETTER_WIDTH = 7;
/** Uže od ovoga se natpisi ispod stubića ne čitaju, pa se grafikon pomera u stranu. */
const MIN_GROUP = 48;
const BAR_SPACE = 16;
/** Do ovoliko tačaka jedne serije vrednosti stoje i na samom grafikonu. */
const MAX_VALUES = 8;

/** Ključevi su redni brojevi, jer ime serije može da se ponovi ili da sadrži tačku. */
const toRows = ({ labels, series }: Chart) =>
  labels.map((label, index) => ({ label, ...Object.fromEntries(series.map(({ values }, serie) => [`s${serie}`, values[index]])) }));

const hasNegative = ({ series }: Chart) => series.some(({ values }) => values.some((value) => value !== null && value < 0));

function Reading({ active, payload, label, unit }: TooltipContentProps & { unit?: string }) {
  if (!active || payload.length === 0) return null;
  return (
    <div className={styles.tooltip}>
      <p>{label ?? payload[0].name}</p>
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

const shorten = (text: string, room: number) => (text.length > room ? `${text.slice(0, room - 1).trimEnd()}…` : text);

type TickProps = { x?: number; y?: number; payload?: { value: string }; room: number };

function LabelBelow({ x = 0, y = 0, payload, room }: TickProps) {
  const text = String(payload?.value ?? "");
  return (
    <text x={x} y={y + 12} textAnchor="middle" className={styles.axis}>
      <title>{text}</title>
      {shorten(text, room)}
    </text>
  );
}

/** Dugačak naziv se deli u najviše dva reda. */
function toTwoLines(text: string, room: number): string[] {
  if (text.length <= room) return [text];
  const space = text.lastIndexOf(" ", room);
  if (space <= 0) return [shorten(text, room)];
  return [text.slice(0, space), shorten(text.slice(space + 1), room)];
}

function LabelLeft({ x = 0, y = 0, payload, room }: TickProps) {
  const text = String(payload?.value ?? "");
  const lines = toTwoLines(text, room);
  return (
    <text x={x} y={y} textAnchor="end" className={styles.axis}>
      <title>{text}</title>
      {lines.map((line, index) => (
        <tspan key={index} x={x} dy={index === 0 ? (lines.length === 1 ? 4 : -3) : 14}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

export function Bars({ chart }: PlotProps) {
  const [width, setWidth] = useState(0);
  const { unit, labels, series } = chart;
  const minWidth = AXIS_WIDTH + labels.length * Math.max(MIN_GROUP, series.length * BAR_SPACE + 12);
  const group = (Math.max(width, minWidth) - AXIS_WIDTH) / labels.length;
  return (
    <div className={styles.plot}>
      <div style={{ minWidth }}>
        <ResponsiveContainer width="100%" height={240} onResize={setWidth}>
          <BarChart data={toRows(chart)} margin={{ top: 20, right: 4, bottom: 4, left: 0 }} barGap={2} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="label"
              interval={0}
              height={24}
              tickLine={false}
              axisLine={{ stroke: "var(--border-soft)" }}
              tick={<LabelBelow room={Math.max(4, Math.floor(group / LETTER_WIDTH))} />}
            />
            <YAxis width={AXIS_WIDTH} tickLine={false} axisLine={false} tick={AXIS_TEXT} tickFormatter={shortValue} />
            <Tooltip
              cursor={{ fill: "var(--selected)", opacity: 0.6 }}
              content={(props) => <Reading {...props} unit={unit} />}
              isAnimationActive={false}
            />
            {hasNegative(chart) && <ReferenceLine y={0} stroke="var(--border-strong)" />}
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
                {series.length === 1 && labels.length <= MAX_VALUES && (
                  <LabelList dataKey={`s${index}`} position="top" className={styles.value} formatter={shortValue} />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Raste u visinu, pa na telefon staju i dugački nazivi. */
export function HorizontalBars({ chart }: PlotProps) {
  const [width, setWidth] = useState(0);
  const { unit, labels, series } = chart;
  const isSingle = series.length === 1;
  const longest = Math.max(...labels.map((label) => label.length));
  const labelWidth = Math.min(longest * LETTER_WIDTH + 12, Math.max(100, width * 0.38));
  const height = labels.length * Math.max(38, series.length * BAR_SPACE + 14) + (isSingle ? 8 : 36);
  return (
    <ResponsiveContainer width="100%" height={height} onResize={setWidth}>
      <BarChart
        data={toRows(chart)}
        layout="vertical"
        margin={{ top: 4, right: isSingle ? 60 : 12, bottom: 4, left: 0 }}
        barGap={2}
        barCategoryGap="18%"
      >
        {!isSingle && <CartesianGrid horizontal={false} stroke="var(--border)" />}
        {/* Jedna serija ima vrednost uz svaki stubić, pa joj osa ne treba. */}
        <XAxis type="number" hide={isSingle} height={24} tickLine={false} axisLine={false} tick={AXIS_TEXT} tickFormatter={shortValue} />
        <YAxis
          type="category"
          dataKey="label"
          interval={0}
          width={labelWidth}
          tickLine={false}
          axisLine={{ stroke: "var(--border-soft)" }}
          tick={<LabelLeft room={Math.floor((labelWidth - 12) / LETTER_WIDTH)} />}
        />
        <Tooltip
          cursor={{ fill: "var(--selected)", opacity: 0.6 }}
          content={(props) => <Reading {...props} unit={unit} />}
          isAnimationActive={false}
        />
        {hasNegative(chart) && <ReferenceLine x={0} stroke="var(--border-strong)" />}
        {series.map(({ name }, index) => (
          <Bar
            key={index}
            dataKey={`s${index}`}
            name={name}
            fill={SERIES_COLORS[index]}
            maxBarSize={20}
            radius={[0, 4, 4, 0]}
            isAnimationActive={false}
          >
            {isSingle && <LabelList dataKey={`s${index}`} position="right" className={styles.value} formatter={shortValue} />}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Lines({ chart }: PlotProps) {
  const { unit, labels, series } = chart;
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={toRows(chart)} margin={{ top: 20, right: 16, bottom: 4, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="label"
          interval="equidistantPreserveStart"
          minTickGap={8}
          height={24}
          padding={{ left: 12, right: 12 }}
          tickLine={false}
          axisLine={{ stroke: "var(--border-soft)" }}
          tick={AXIS_TEXT}
        />
        {/* Linija pokazuje promenu, pa osa ne mora da kreće od nule. */}
        <YAxis width={AXIS_WIDTH} domain={["auto", "auto"]} tickLine={false} axisLine={false} tick={AXIS_TEXT} tickFormatter={shortValue} />
        <Tooltip
          cursor={{ stroke: "var(--border-strong)" }}
          content={(props) => <Reading {...props} unit={unit} />}
          isAnimationActive={false}
        />
        {series.map(({ name }, index) => {
          const color = SERIES_COLORS[index];
          const dot = { r: 4, fill: color, stroke: "var(--surface)", strokeWidth: 2 };
          return (
            <Line
              key={index}
              dataKey={`s${index}`}
              name={name}
              type="linear"
              stroke={color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              dot={labels.length <= 12 ? dot : false}
              activeDot={{ ...dot, r: 6 }}
              isAnimationActive={false}
            >
              {series.length === 1 && labels.length <= MAX_VALUES && (
                <LabelList dataKey={`s${index}`} position="top" offset={8} className={styles.value} formatter={shortValue} />
              )}
            </Line>
          );
        })}
      </LineChart>
    </ResponsiveContainer>
  );
}

type CornerProps = TickProps & { textAnchor?: "start" | "middle" | "end" };

function CornerLabel({ x = 0, y = 0, payload, textAnchor, room }: CornerProps) {
  const text = String(payload?.value ?? "");
  return (
    <text x={x} y={y} textAnchor={textAnchor} className={styles.axis}>
      <title>{text}</title>
      {toTwoLines(text, room).map((line, index) => (
        <tspan key={index} x={x} dy={index === 0 ? 4 : 14}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

export function RadarPlot({ chart }: PlotProps) {
  const { unit, series } = chart;
  return (
    <ResponsiveContainer width="100%" height={300}>
      <RadarChart data={toRows(chart)} outerRadius="66%">
        <PolarGrid stroke="var(--border-soft)" />
        <PolarAngleAxis dataKey="label" tick={<CornerLabel room={13} />} />
        <PolarRadiusAxis domain={[0, "auto"]} tick={false} axisLine={false} />
        <Tooltip content={(props) => <Reading {...props} unit={unit} />} isAnimationActive={false} />
        {series.map(({ name }, index) => (
          <Radar
            key={index}
            dataKey={`s${index}`}
            name={name}
            stroke={SERIES_COLORS[index]}
            strokeWidth={2}
            fill={SERIES_COLORS[index]}
            fillOpacity={0.12}
            dot={{ r: 3, fill: SERIES_COLORS[index], fillOpacity: 1 }}
            isAnimationActive={false}
          />
        ))}
      </RadarChart>
    </ResponsiveContainer>
  );
}

export function Pie({ chart: { unit, labels, series } }: PlotProps) {
  const slices = labels.map((name, index) => ({ name, value: series[0].values[index] ?? 0, fill: SERIES_COLORS[index] }));
  const total = slices.reduce((sum, { value }) => sum + value, 0);
  return (
    <div className={styles.pie}>
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Tooltip content={(props) => <Reading {...props} unit={unit} />} isAnimationActive={false} />
          <Slices
            data={slices}
            dataKey="value"
            nameKey="name"
            outerRadius="96%"
            startAngle={90}
            endAngle={-270}
            stroke="var(--surface)"
            strokeWidth={2}
            isAnimationActive={false}
          />
        </PieChart>
      </ResponsiveContainer>
      <ul>
        {slices.map(({ name, value, fill }, index) => (
          <li key={index}>
            <i style={{ background: fill }} />
            <span>{name}</span>
            <strong>{formatPercent(value / total)}</strong>
            {unit !== "%" && <small>{formatValue(value, unit)}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}
