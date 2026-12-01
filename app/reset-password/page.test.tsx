import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ResetPasswordPage from '@/app/reset-password/page';

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
}));
vi.mock('@/lib/supabase/client', () => ({ supabase: { auth } }));

const signedIn = { data: { session: { user: { id: 'u1' } } }, error: null };
const signedOut = { data: { session: null }, error: null };

const typePasswords = (a: string, b: string) => {
  const [p, c] = document.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]');
  fireEvent.change(p, { target: { value: a } });
  fireEvent.change(c, { target: { value: b } });
  fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
};

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/reset-password?code=abc');
  auth.getSession.mockResolvedValue(signedIn);
  auth.verifyOtp.mockResolvedValue({ error: null });
  auth.updateUser.mockResolvedValue({ error: null });
});

describe('Set new password page', () => {
  it('shows the form once the link has signed you in, and cleans the code from the address', async () => {
    render(<ResetPasswordPage />);
    expect(screen.getByText('Checking your link…')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Save new password' })).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });

  it('says the link is expired when there is no session', async () => {
    auth.getSession.mockResolvedValue(signedOut);
    render(<ResetPasswordPage />);
    expect(await screen.findByText(/expired or was already used/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login');
  });

  it('shows Supabase’s error from the link', async () => {
    window.history.replaceState(null, '', '/reset-password#error=access_denied&error_description=Email+link+is+invalid+or+has+expired');
    render(<ResetPasswordPage />);
    expect(await screen.findByText(/Email link is invalid or has expired/)).toBeInTheDocument();
    expect(auth.getSession).not.toHaveBeenCalled();
  });

  it('accepts token_hash links (any browser)', async () => {
    window.history.replaceState(null, '', '/reset-password?token_hash=th&type=recovery');
    render(<ResetPasswordPage />);
    await screen.findByRole('button', { name: 'Save new password' });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'th', type: 'recovery' });
  });

  it('rejects a bad token_hash link', async () => {
    window.history.replaceState(null, '', '/reset-password?token_hash=th&type=recovery');
    auth.verifyOtp.mockResolvedValue({ error: { message: 'Token has expired' } });
    render(<ResetPasswordPage />);
    expect(await screen.findByText(/Token has expired/)).toBeInTheDocument();
  });

  it('checks length and that both passwords match', async () => {
    render(<ResetPasswordPage />);
    await screen.findByRole('button', { name: 'Save new password' });
    typePasswords('short', 'short');
    expect(screen.getByRole('alert')).toHaveTextContent('at least 8 characters');
    typePasswords('longenough1', 'longenough2');
    expect(screen.getByRole('alert')).toHaveTextContent('don’t match');
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('saves the new password and goes to the app', async () => {
    render(<ResetPasswordPage />);
    await screen.findByRole('button', { name: 'Save new password' });
    typePasswords('newpassword1', 'newpassword1');
    await waitFor(() => expect(auth.updateUser).toHaveBeenCalledWith({ password: 'newpassword1' }));
    expect(await screen.findByText(/Your password has been changed/)).toBeInTheDocument();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'), { timeout: 3000 });
  });

  it('explains when the new password is the same as the old one', async () => {
    auth.updateUser.mockResolvedValue({ error: { message: 'New password should be different from the old password.' } });
    render(<ResetPasswordPage />);
    await screen.findByRole('button', { name: 'Save new password' });
    typePasswords('newpassword1', 'newpassword1');
    expect(await screen.findByRole('alert')).toHaveTextContent('different from your old one');
  });
});
