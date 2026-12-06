// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The Supabase dashboard editor only has one file, so the function must never
// import other project files, and both copies must be the same and up to date
// with template.ts. Fix: node scripts/build-dashboard-function.mjs

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const index = read('./index.ts');
const dashboard = read('../_dashboard/notify-event-status.ts');

describe('notify-event-status is one self-contained file', () => {
  it('imports nothing from other files (only npm: packages)', () => {
    const imports = [...index.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const from of imports) expect(from).toMatch(/^npm:/);
  });

  it('index.ts and the dashboard copy are the same file', () => {
    expect(index).toBe(dashboard);
  });

  it('includes the current email template', () => {
    const template = read('./template.ts')
      .replace(/^(\/\/.*\n)+\n/, '')
      .replace(/^export /gm, '')
      .trimEnd();
    expect(index).toContain(template);
  });
});
