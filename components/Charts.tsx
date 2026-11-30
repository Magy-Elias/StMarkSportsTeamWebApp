import type { ReactNode } from 'react';
import type { Bar } from '@/lib/analytics';

// Simple charts for the home page, drawn with plain HTML (no chart library).
// Each bar shows its value on hover / focus.

/** A chart card: title, short note and the chart. */
export function ChartCard({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <figure className="chart-card">
      <figcaption>
        <h2>{title}</h2>
        {note ? <p>{note}</p> : null}
      </figcaption>
      {children}
    </figure>
  );
}

const niceMax = (bars: Bar[]) => Math.max(1, ...bars.map((b) => b.value));

/** Vertical bars, e.g. one per month. `highlight` = index of the bar to mark (this month). */
export function ColumnChart({ bars, unit, highlight }: { bars: Bar[]; unit: string; highlight?: number }) {
  const max = niceMax(bars);
  const total = bars.reduce((n, b) => n + b.value, 0);
  if (!total) return <p className="chart-empty">No data yet.</p>;
  return (
    <div className="col-chart" role="list">
      {bars.map((b, i) => {
        const tip = `${b.hint ?? b.label}: ${b.value} ${unit}`;
        return (
          <div key={`${b.label}-${i}`} className={`col${i === highlight ? ' is-current' : ''}`} role="listitem" tabIndex={0} aria-label={tip}>
            <span className="col-tip">{tip}</span>
            <span className="col-value">{b.value || ''}</span>
            <span className="col-track">
              <span className="col-bar" style={{ height: `${(b.value / max) * 100}%` }} />
            </span>
            <span className="col-label">{b.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Horizontal bars with the label and value written next to each. `tone` gives each row its own color class. */
export function BarList({ bars, unit, tones }: { bars: Bar[]; unit: string; tones?: string[] }) {
  const max = niceMax(bars);
  const total = bars.reduce((n, b) => n + b.value, 0);
  if (!total) return <p className="chart-empty">No data yet.</p>;
  return (
    <ul className="bar-list">
      {bars.map((b, i) => {
        const pct = Math.round((b.value / total) * 100);
        return (
          <li key={b.label} title={`${b.label}: ${b.value} ${unit} (${pct}%)`}>
            <div className="bar-row-head">
              <span>{b.label}</span>
              <span className="bar-row-value">
                {b.value} <small>· {pct}%</small>
              </span>
            </div>
            <span className="bar-track">
              <span className={`bar-fill ${tones?.[i] ?? ''}`} style={{ width: `${(b.value / max) * 100}%` }} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
