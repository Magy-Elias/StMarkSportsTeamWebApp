import { describe, expect, it } from 'vitest';
import { decodeViewer, encodeViewer } from '@/lib/viewerHeader';
import type { Viewer } from '@/lib/roles';

describe('viewer header', () => {
  const viewer: Viewer = { id: 'u1', email: 'mina@example.com', name: 'مينا', role: 'admin', member: true };

  it('round-trips a viewer, including Arabic names', () => {
    expect(decodeViewer(encodeViewer(viewer))).toEqual(viewer);
  });

  it('passes "logged out" as null', () => {
    expect(decodeViewer(encodeViewer(null))).toBeNull();
  });

  it('returns undefined (look it up) when missing or broken', () => {
    expect(decodeViewer(null)).toBeUndefined();
    expect(decodeViewer('not json')).toBeUndefined();
    expect(decodeViewer(encodeURIComponent(JSON.stringify({ email: 'x' })))).toBeUndefined();
  });

  it('never trusts an unknown role', () => {
    const v = decodeViewer(encodeURIComponent(JSON.stringify({ ...viewer, role: 'superuser' })));
    expect(v?.role).toBe('user');
  });
});
