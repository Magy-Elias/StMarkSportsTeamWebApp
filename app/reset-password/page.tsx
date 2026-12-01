'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { EmailOtpType } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';
import PasswordInput, { MIN_PASSWORD, PasswordRules } from '@/components/PasswordInput';

// Set a new password, opened from the "Forgot password?" email (login page).
// Supabase's link signs you in for this reset in one of two ways:
//   ?code=…                      default email: the Supabase client reads it
//                                by itself (same browser that asked for it)
//   ?token_hash=…&type=recovery  if the email template is changed to use it
//                                (works in any browser, e.g. a phone's mail app)
// Then you type the new password twice and you're in.

type State = 'checking' | 'ready' | 'invalid' | 'done';

/** Supabase's own error in the link (expired / already used), if any. */
function linkError(): string | null {
  const params = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.slice(1));
  return params.get('error_description') ?? hash.get('error_description');
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const [state, setState] = useState<State>('checking');
  const [reason, setReason] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const fromLink = linkError();
      if (fromLink) {
        setReason(fromLink);
        return setState('invalid');
      }
      const params = new URLSearchParams(window.location.search);
      const tokenHash = params.get('token_hash');
      if (tokenHash) {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: (params.get('type') as EmailOtpType) || 'recovery',
        });
        if (!active) return;
        if (error) {
          setReason(error.message);
          return setState('invalid');
        }
      }
      // getSession waits for the client to finish reading ?code= from the link.
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      if (error || !data.session) {
        setReason(error?.message ?? null);
        return setState('invalid');
      }
      // Clean the one-time code out of the address bar.
      window.history.replaceState(null, '', '/reset-password');
      setState('ready');
    })();
    return () => {
      active = false;
    };
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD) return setError(`The password must be at least ${MIN_PASSWORD} characters.`);
    if (password !== confirm) return setError('The two passwords don’t match.');
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      return setError(
        /different from the old/i.test(error.message) ? 'Please choose a password different from your old one.' : error.message,
      );
    }
    setState('done');
    setTimeout(() => {
      router.replace('/');
      router.refresh();
    }, 1500);
  };

  return (
    <div className="login-page">
      <section className="card login-card">
        <img src="/logo.svg" alt="ONE99 Sports Team" className="login-logo" />
        <h1>Set new password</h1>

        {state === 'checking' && <p className="muted" role="status">Checking your link…</p>}

        {state === 'invalid' && (
          <>
            <p className="error" role="alert">
              This link has expired or was already used{reason ? ` (${reason})` : ''}. Links only work once, in the
              browser where you asked for them.
            </p>
            <p className="muted">
              <Link href="/login">Back to sign in</Link> and choose “Forgot password?” again.
            </p>
          </>
        )}

        {state === 'ready' && (
          <form onSubmit={onSubmit} className="form">
            <p className="muted">Choose a new password for your account.</p>
            <label>
              <span>New password</span>
              <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" autoFocus />
            </label>
            <PasswordRules password={password} confirm={confirm} />
            <label>
              <span>Confirm new password</span>
              <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" />
            </label>
            <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save new password'}</button>
            {error && <p className="error" role="alert">{error}</p>}
          </form>
        )}

        {state === 'done' && (
          <p className="success" role="status">Your password has been changed. Taking you to the app…</p>
        )}
      </section>
    </div>
  );
}
