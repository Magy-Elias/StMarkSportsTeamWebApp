import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Bar } from '@/lib/analytics';

// Simple charts for the home page, drawn with plain HTML (no chart library).
// Each bar shows its value on hover / focus.

/** A chart card: title, short note and the chart. */
export function ChartCard({ title, note, wide, children }: { title: string; note?: string; wide?: boolean; children: ReactNode }) {
  return (
    <figure className={`chart-card${wide ? ' is-wide' : ''}`}>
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

/**
 * Horizontal bars with the label and value written next to each. `tones` gives
 * each row its own color class; `share` adds each bar's % of the total.
 */
export function BarList({
  bars,
  unit,
  tones,
  share = true,
  max: fixedMax,
  start = 0,
}: {
  bars: Bar[];
  unit: string;
  tones?: string[];
  share?: boolean;
  /** Scale for the bars (e.g. the biggest value on any page), so pages compare. */
  max?: number;
  /** Rank of the first bar (pages after the first), shown as "11.", "12."… */
  start?: number;
}) {
  const max = fixedMax ?? niceMax(bars);
  const total = bars.reduce((n, b) => n + b.value, 0);
  if (!total) return <p className="chart-empty">No data yet.</p>;
  return (
    <ul className="bar-list">
      {bars.map((b, i) => {
        const pct = Math.round((b.value / total) * 100);
        return (
          <li key={b.href ?? b.label} title={`${b.label}${b.hint ? ` (${b.hint})` : ''}: ${b.value} ${unit}${share ? ` (${pct}%)` : ''}`}>
            <div className="bar-row-head">
              <span className="bar-row-label" dir="auto">
                {start > 0 || fixedMax != null ? <span className="bar-rank">{start + i + 1}.</span> : null}
                {b.href ? <Link href={b.href}>{b.label}</Link> : b.label}
                {b.hint && <small> · {b.hint}</small>}
              </span>
              <span className="bar-row-value">
                {b.value}
                {share && <small> · {pct}%</small>}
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
