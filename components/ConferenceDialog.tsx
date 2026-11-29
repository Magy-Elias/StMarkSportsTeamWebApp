'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { formatConferenceDates, type Conference } from '@/lib/conferences';

export type Member = { id: string; name: string };

/**
 * Admin: popup to add a conference, or edit one (`conference` given). Uses the
 * browser's <dialog>, like the Decline popup.
 */
export default function ConferenceDialog({
  conference,
  conferences,
  members,
  onClose,
}: {
  conference?: Conference;
  /** All conferences, to stop two from covering the same days. */
  conferences: Conference[];
  members: Member[];
  onClose: () => void;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(conference?.name ?? '');
  const [start, setStart] = useState(conference?.start_date ?? '');
  const [end, setEnd] = useState(conference?.end_date ?? '');
  const [leader, setLeader] = useState(conference?.leader_id ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  // Two conferences on the same days would both claim the same events.
  const overlapping = conferences.find((c) => c.id !== conference?.id && start && end && c.start_date <= end && start <= c.end_date);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (end < start) return setError('The last day must be on or after the first day.');
    if (overlapping) return setError(`These days overlap with “${overlapping.name}” (${formatConferenceDates(overlapping)}).`);
    setSaving(true);
    setError(null);
    const row = { name: name.trim(), start_date: start, end_date: end, leader_id: leader || null };
    const { error } = conference
      ? await supabase.from('conferences').update(row).eq('id', conference.id)
      : await supabase.from('conferences').insert(row);
    setSaving(false);
    if (error) return setError(error.message);
    router.refresh();
    onClose();
  };

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="conference-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !saving) onClose();
      }}
    >
      <form onSubmit={submit} className="modal-body">
        <h2 id="conference-dialog-title">{conference ? 'Edit conference' : 'New conference'}</h2>
        <label>
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Winter Conference 2026" required autoFocus />
        </label>
        <div className="modal-row">
          <label>
            <span>First day</span>
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} max="9999-12-31" required />
          </label>
          <label>
            <span>Last day</span>
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} min={start || undefined} max="9999-12-31" required />
          </label>
        </div>
        <label>
          <span>Conference leader</span>
          <select value={leader} onChange={(e) => setLeader(e.target.value)} required>
            <option value="">Choose a team member…</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
        {overlapping && !error && (
          <p className="field-hint is-error">Overlaps with “{overlapping.name}” ({formatConferenceDates(overlapping)}).</p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : conference ? 'Save changes' : 'Add conference'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
