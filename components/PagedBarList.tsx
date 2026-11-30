'use client';

import { useState } from 'react';
import { BarList } from '@/components/Charts';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons';
import type { Bar } from '@/lib/analytics';

const PAGE_SIZE = 10;

/**
 * BarList shown 10 bars at a time with Previous / Next. Every page uses the
 * same scale (the biggest value overall), so bars on different pages compare.
 */
export default function PagedBarList({ bars, unit }: { bars: Bar[]; unit: string }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(bars.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const start = current * PAGE_SIZE;
  const max = Math.max(1, ...bars.map((b) => b.value));

  return (
    <>
      <BarList bars={bars.slice(start, start + PAGE_SIZE)} unit={unit} share={false} max={max} start={start} />
      {pages > 1 && (
        <nav className="bar-pager" aria-label="Pages">
          <span className="bar-pager-info" aria-live="polite">
            {start + 1}–{Math.min(start + PAGE_SIZE, bars.length)} of {bars.length} events
          </span>
          <span className="bar-pager-buttons">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPage(current - 1)} disabled={current === 0}>
              <ChevronLeftIcon size={16} /> Previous
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPage(current + 1)} disabled={current >= pages - 1}>
              Next <ChevronRightIcon size={16} />
            </button>
          </span>
        </nav>
      )}
    </>
  );
}
