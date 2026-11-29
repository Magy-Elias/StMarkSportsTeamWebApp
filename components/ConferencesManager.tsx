'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { formatConferenceDates, type Conference } from '@/lib/conferences';
import { EditIcon, TrashIcon } from '@/components/icons';

type Member = { id: string; name: string };
type Draft = { id: string | null; name: string; start_date: string; end_date: string; leader_id: string };

const emptyDraft = (): Draft => ({ id: null, name: '', start_date: '', end_date: '', leader_id: '' });

/** Admin: add, edit and delete conferences. */
export default function ConferencesManager({ conferences, members }: { conferences: Conference[]; members: Member[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  // Two conferences on the same days would both claim the same events.
  const overlapping = conferences.find(
    (c) => c.id !== draft.id && draft.start_date && draft.end_date && c.start_date <= draft.end_date && draft.start_date <= c.end_date,
  );

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.end_date < draft.start_date) return setError('The end date must be on or after the start date.');
    if (overlapping) return setError(`These days overlap with “${overlapping.name}” (${formatConferenceDates(overlapping)}).`);
    setSaving(true);
    setError(null);
    const row = {
      name: draft.name.trim(),
      start_date: draft.start_date,
      end_date: draft.end_date,
      leader_id: draft.leader_id || null,
    };
    const { error } = draft.id
      ? await supabase.from('conferences').update(row).eq('id', draft.id)
      : await supabase.from('conferences').insert(row);
    setSaving(false);
    if (error) return setError(error.message);
    setDraft(emptyDraft());
    router.refresh();
  };

  const remove = async (c: Conference) => {
    if (!confirm(`Delete the conference “${c.name}”? Its events stay; they just won't have a conference leader.`)) return;
    const { error } = await supabase.from('conferences').delete().eq('id', c.id);
    if (error) return setError(error.message);
    if (draft.id === c.id) setDraft(emptyDraft());
    router.refresh();
  };

  return (
    <div className="conferences-manager">
      <form onSubmit={onSubmit} className="form card conference-form">
        <h2>{draft.id ? 'Edit conference' : 'New conference'}</h2>
        <label>
          <span>Name</span>
          <input value={draft.name} onChange={set('name')} placeholder="e.g. Winter Conference 2026" required />
        </label>
        <div className="conference-form-row">
          <label>
            <span>First day</span>
            <input type="date" value={draft.start_date} onChange={set('start_date')} max="9999-12-31" required />
          </label>
          <label>
            <span>Last day</span>
            <input type="date" value={draft.end_date} onChange={set('end_date')} min={draft.start_date || undefined} max="9999-12-31" required />
          </label>
        </div>
        <label>
          <span>Conference leader</span>
          <select value={draft.leader_id} onChange={set('leader_id')} required>
            <option value="">Choose a team member…</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
        {overlapping && (
          <p className="field-hint is-error">Overlaps with “{overlapping.name}” ({formatConferenceDates(overlapping)}).</p>
        )}
        <div className="conference-form-actions">
          <button type="submit" disabled={saving}>{saving ? 'Saving…' : draft.id ? 'Save changes' : 'Add conference'}</button>
          {draft.id && (
            <button type="button" className="link" onClick={() => setDraft(emptyDraft())}>Cancel</button>
          )}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>

      {conferences.length > 0 && (
        <ul className="conference-admin-list">
          {conferences.map((c) => (
            <li key={c.id}>
              <span dir="auto"><strong>{c.name}</strong> <span className="muted">· {formatConferenceDates(c)}</span></span>
              <span className="conference-admin-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    setDraft({ id: c.id, name: c.name, start_date: c.start_date, end_date: c.end_date, leader_id: c.leader_id ?? '' })
                  }
                >
                  <EditIcon size={16} /> Edit
                </button>
                <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => void remove(c)}>
                  <TrashIcon size={16} /> Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
