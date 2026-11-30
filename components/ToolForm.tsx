'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import type { Tool } from '@/lib/tools';

/** Add a tool, or edit one (`tool` given). Admin only (database rule). */
export default function ToolForm({ tool }: { tool?: Tool }) {
  const router = useRouter();
  const [name, setName] = useState(tool?.name ?? '');
  const [quantity, setQuantity] = useState(tool?.quantity != null ? String(tool.quantity) : '');
  const [inStock, setInStock] = useState(tool?.in_stock ?? true);
  const [notes, setNotes] = useState(tool?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Please enter the tool’s name.');
    setSaving(true);
    setError(null);
    const row = {
      name: name.trim(),
      quantity: quantity === '' ? null : Number(quantity),
      in_stock: inStock,
      notes: notes.trim() || null,
    };
    const { error } = tool
      ? await supabase.from('tools').update(row).eq('id', tool.id)
      : await supabase.from('tools').insert(row);
    if (error) {
      setSaving(false);
      return setError(`Could not save: ${error.message}`);
    }
    router.push('/tools');
    router.refresh();
  };

  return (
    <section className="card tool-card">
      <header className="tool-card-head">
        <h2>{tool ? 'Edit tool' : 'Add tool'}</h2>
        <Link href="/tools" className="tool-back">Back to list</Link>
      </header>
      <form onSubmit={onSubmit} className="form tool-form">
        <label>
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cones" required autoFocus />
        </label>
        <div className="tool-form-row">
          <label>
            <span>Quantity</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))}
              placeholder="–"
            />
          </label>
          <label className="tool-stock">
            <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} />
            <span>In stock</span>
          </label>
        </div>
        <label>
          <span>Description / notes</span>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes about condition, location, storage…"
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div>
          <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save tool'}</button>
        </div>
      </form>
    </section>
  );
}
