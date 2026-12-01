'use client';

import { useState } from 'react';
import { EyeIcon, EyeOffIcon } from '@/components/icons';

/** Shortest password allowed when setting one (login and reset password). */
export const MIN_PASSWORD = 8;

/** Password box with a show / hide button. */
export default function PasswordInput({
  value,
  onChange,
  autoComplete,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  autoFocus?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="password-field">
      <input
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        autoFocus={autoFocus}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        title={show ? 'Hide password' : 'Show password'}
      >
        {show ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
      </button>
    </div>
  );
}

/**
 * The password rules, shown under the new-password box (first-time login and
 * reset password). Each rule gets a tick once the typed password meets it.
 */
export function PasswordRules({ password, confirm, id }: { password: string; confirm: string; id?: string }) {
  const rules = [
    { ok: password.length >= MIN_PASSWORD, text: `At least ${MIN_PASSWORD} characters` },
    { ok: password !== '' && password === confirm, text: 'Both passwords match' },
  ];
  return (
    <div className="password-rules" id={id}>
      <p>Password rules:</p>
      <ul>
        {rules.map((r) => (
          <li key={r.text} className={r.ok ? 'is-ok' : ''}>
            <span className="password-rule-mark" aria-hidden="true">{r.ok ? '✓' : '•'}</span>
            {r.text}
            <span className="sr-only">{r.ok ? ' (done)' : ' (not yet)'}</span>
          </li>
        ))}
      </ul>
      <p className="password-rules-note">Letters, numbers, symbols and spaces are all allowed.</p>
    </div>
  );
}
