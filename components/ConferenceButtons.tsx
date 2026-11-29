'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import ConferenceDialog, { type Member } from '@/components/ConferenceDialog';
import type { Conference } from '@/lib/conferences';
import { EditIcon, TrashIcon } from '@/components/icons';

/** Admin: "+ Add conference" button (top right of the Conferences page). */
export function AddConferenceButton({ conferences, members }: { conferences: Conference[]; members: Member[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        + Add conference
      </button>
      {open && <ConferenceDialog conferences={conferences} members={members} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Admin: Edit / Delete buttons on a conference card. */
export function ConferenceCardActions({
  conference,
  conferences,
  members,
}: {
  conference: Conference;
  conferences: Conference[];
  members: Member[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    if (!confirm(`Delete the conference “${conference.name}”? Its events stay; they just won’t have a conference leader.`)) return;
    setBusy(true);
    const { error } = await supabase.from('conferences').delete().eq('id', conference.id);
    setBusy(false);
    if (error) return alert(`Could not delete: ${error.message}`);
    router.refresh();
  };

  return (
    <div className="conference-actions">
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)} disabled={busy}>
        <EditIcon size={16} /> Edit
      </button>
      <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => void remove()} disabled={busy}>
        <TrashIcon size={16} /> Delete
      </button>
      {editing && (
        <ConferenceDialog conference={conference} conferences={conferences} members={members} onClose={() => setEditing(false)} />
      )}
    </div>
  );
}
