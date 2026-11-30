'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { TrashIcon } from '@/components/icons';

/** Admin: delete a tool (after a confirmation). */
export default function DeleteToolButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-danger-ghost btn-sm"
      disabled={busy}
      aria-label={`Delete ${name}`}
      onClick={async () => {
        if (!confirm(`Delete “${name}”?`)) return;
        setBusy(true);
        const { error } = await supabase.from('tools').delete().eq('id', id);
        setBusy(false);
        if (error) return alert(`Could not delete: ${error.message}`);
        router.refresh();
      }}
    >
      <TrashIcon size={16} /> Delete
    </button>
  );
}
