'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import PasswordInput, { MIN_PASSWORD, PasswordRules } from '@/components/PasswordInput';

// Sign in, email first:
//   1. Type your email → Continue. The email must be on the team list
//      (public.users, filled in by the admin in Supabase).
//   2a. You already have a password → type it → Sign in.
//   2b. First time (no account yet) → set a password + confirm → you're signed
//       in straight away.
//   Forgot your password? On step 2a, "Forgot password?" emails a link that
//   opens /reset-password, where you set a new one.

// Only follow redirects to pages on this site (blocks "//evil.com" etc.).
const safeNext = (next: string | null) =>
  next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/';

type Step = 'email' | 'password' | 'set_password';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const enter = () => {
    router.replace(safeNext(searchParams.get('next')));
    router.refresh();
  };

  const backToEmail = () => {
    setStep('email');
    setPassword('');
    setConfirm('');
    setError(null);
    setNotice(null);
  };

  // Step 1: what does this email need?
  const checkEmail = async () => {
    const { data, error } = await supabase.rpc('login_email_status', { p_email: email.trim() });
    if (error) return setError(`Could not check this email: ${error.message}`);
    if (data === 'not_member') return setError('This email isn’t on the ONE99 team list. Please ask the admin to add you.');
    if (data === 'no_password') return setError('This account has no password yet. Please ask the admin for help.');
    setStep(data === 'set_password' ? 'set_password' : 'password');
  };

  // Emails a link to /reset-password (only works for an existing account; the
  // email was already checked against the team list in step 1).
  const sendResetLink = async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (error) {
      return setError(
        /rate limit|security purposes/i.test(error.message)
          ? 'Too many emails were sent. Please wait a few minutes and try again.'
          : `Could not send the email: ${error.message}`,
      );
    }
    setPassword('');
    setNotice(`We sent a link to ${email.trim()}. Open it to set a new password (check spam too).`);
  };

  const signIn = async () => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return enter();
    if (error.message === 'Invalid login credentials') return setError('Wrong password.');
    if (/not confirmed/i.test(error.message)) {
      return setError('Please confirm your email first: open the link we sent you, then sign in.');
    }
    setError(error.message);
  };

  // First time: create the account with the chosen password and sign in.
  const setFirstPassword = async () => {
    if (password.length < MIN_PASSWORD) return setError(`The password must be at least ${MIN_PASSWORD} characters.`);
    if (password !== confirm) return setError('The two passwords don’t match.');
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: `${window.location.origin}/login` },
    });
    if (error) return setError(error.message);
    if (data.session) return enter();
    // Supabase is set to confirm new emails first.
    setStep('password');
    setPassword('');
    setConfirm('');
    setNotice('Your password is set. We sent a confirmation link to your email: open it, then sign in here.');
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (step === 'email') await checkEmail();
      else if (step === 'password') await signIn();
      else await setFirstPassword();
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="form">
      <label>
        <span>Email</span>
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            // Changing the email starts over from "Continue".
            if (step !== 'email') backToEmail();
          }}
          required
          autoFocus
        />
      </label>

      {step === 'password' && (
        <>
          <label>
            <span>Password</span>
            <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
          </label>
          <button type="button" className="login-forgot" onClick={sendResetLink} disabled={loading}>
            Forgot password?
          </button>
        </>
      )}

      {step === 'set_password' && (
        <>
          <p className="login-welcome">Welcome! This is your first time here, so please set a password.</p>
          <label>
            <span>Set password</span>
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" autoFocus />
          </label>
          <PasswordRules password={password} confirm={confirm} />
          <label>
            <span>Confirm password</span>
            <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" />
          </label>
        </>
      )}

      <button type="submit" disabled={loading}>
        {loading
          ? 'Please wait…'
          : step === 'email'
            ? 'Continue'
            : step === 'password'
              ? 'Sign in'
              : 'Login'}
      </button>
      {notice && <p className="success" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="login-page">
      <section className="card login-card">
        <img src="/logo.svg" alt="ONE99 Sports Team" className="login-logo" />
        <h1>Sign in</h1>
        <p className="muted">Sign in to manage ONE99 Sports Team events.</p>
        <Suspense>
          <LoginForm />
        </Suspense>
      </section>
    </div>
  );
}
