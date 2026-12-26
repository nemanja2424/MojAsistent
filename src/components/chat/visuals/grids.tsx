import { formatPercent, formatValue } from "@/lib/visuals";
import type { PlotProps } from "./plots";
import { SERIES_COLORS } from "./theme";
import styles from "./visuals.module.css";

/** Uz svaki korak stoji koliko ih je ostalo od prethodnog. */
export function Funnel({ chart: { unit, labels, series } }: PlotProps) {
  const values = series[0].values.map((value) => value ?? 0);
  const widest = Math.max(...values);
  return (
    <ol className={styles.funnel}>
      {labels.map((label, index) => (
        <li key={index}>
          <div>
            <span>{label}</span>
            <span>
              <strong>{formatValue(values[index], unit)}</strong>
              {index > 0 && values[index - 1] > 0 && <small> · {formatPercent(values[index] / values[index - 1])}</small>}
            </span>
          </div>
          <i style={{ width: `${(values[index] / widest) * 100}%`, background: SERIES_COLORS[0] }} />
        </li>
      ))}
    </ol>
  );
}

/** Jača zlatna je veća vrednost. Na jakoj podlozi tekst je taman. */
export function Heatmap({ chart: { unit, labels, series } }: PlotProps) {
  const all = series.flatMap(({ values }) => values.filter((value) => value !== null));
  const [least, most] = [Math.min(...all), Math.max(...all)];
  const strength = (value: number) => (most === least ? 0.5 : (value - least) / (most - least));
  return (
    <div className={styles.heatmap} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <td aria-hidden="true" />
            {labels.map((label, index) => (
              <th key={index} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {series.map(({ name, values }, row) => (
            <tr key={row}>
              <th scope="row">{name}</th>
              {values.map((value, index) => {
                if (value === null) return <td key={index}>–</td>;
                const share = strength(value);
                const background = `color-mix(in srgb, var(--primary) ${Math.round(8 + share * 92)}%, var(--surface))`;
                return (
                  <td key={index} title={`${name}, ${labels[index]}: ${formatValue(value, unit)}`} style={{ background, color: share > 0.5 ? "#050505" : undefined }}>
                    {formatValue(value)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
