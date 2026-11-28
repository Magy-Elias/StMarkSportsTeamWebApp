'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { LogoutIcon } from '@/components/icons';

export default function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await supabase.auth.signOut();
        router.replace('/login');
        router.refresh();
      }}
    >
      <LogoutIcon size={17} /> {busy ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
