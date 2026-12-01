import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LoginPage from '@/app/login/page';

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams() }));

const sb = vi.hoisted(() => ({
  rpc: vi.fn(),
  auth: { resetPasswordForEmail: vi.fn(), signInWithPassword: vi.fn(), signUp: vi.fn() },
}));
vi.mock('@/lib/supabase/client', () => ({ supabase: sb }));

beforeEach(() => {
  vi.clearAllMocks();
  sb.auth.resetPasswordForEmail.mockResolvedValue({ error: null });
});

/** Types the email and continues to the given step. */
async function continueAs(status: string) {
  sb.rpc.mockResolvedValue({ data: status, error: null });
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' mina@example.com ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(sb.rpc).toHaveBeenCalled());
}

describe('Login: forgot password', () => {
  it('offers "Forgot password?" for accounts with a password', async () => {
    await continueAs('password');
    expect(await screen.findByRole('button', { name: 'Forgot password?' })).toBeInTheDocument();
  });

  it('is not offered when setting a first password', async () => {
    await continueAs('set_password');
    await screen.findByText(/first time here/);
    expect(screen.queryByRole('button', { name: 'Forgot password?' })).not.toBeInTheDocument();
  });

  it('emails a link to /reset-password', async () => {
    await continueAs('password');
    fireEvent.click(await screen.findByRole('button', { name: 'Forgot password?' }));
    await waitFor(() =>
      expect(sb.auth.resetPasswordForEmail).toHaveBeenCalledWith('mina@example.com', {
        redirectTo: `${window.location.origin}/reset-password`,
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('We sent a link to mina@example.com');
    expect(sb.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('explains the email limit', async () => {
    sb.auth.resetPasswordForEmail.mockResolvedValue({ error: { message: 'email rate limit exceeded' } });
    await continueAs('password');
    fireEvent.click(await screen.findByRole('button', { name: 'Forgot password?' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many emails were sent');
  });
});

describe('Login: first-time password rules', () => {
  it('shows the rules under the password box and ticks them as you type', async () => {
    await continueAs('set_password');
    await screen.findByText(/first time here/);
    const rules = screen.getByText('Password rules:').closest('.password-rules')!;
    expect(rules).toHaveTextContent('At least 8 characters');
    expect(rules).toHaveTextContent('Both passwords match');
    expect(rules.querySelectorAll('li.is-ok')).toHaveLength(0);

    const [p, c] = document.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]');
    fireEvent.change(p, { target: { value: 'longenough' } });
    expect(rules.querySelectorAll('li.is-ok')).toHaveLength(1);
    fireEvent.change(c, { target: { value: 'longenough' } });
    expect(rules.querySelectorAll('li.is-ok')).toHaveLength(2);
  });
});
