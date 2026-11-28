import { getViewer } from '@/lib/viewer';
import SignOutButton from '@/components/SignOutButton';
import { CloseIcon } from '@/components/icons';

// Logged-in accounts whose email isn't on the team list (public.users) land
// here; see proxy.ts.
export default async function NoAccessPage() {
  const viewer = await getViewer();
  return (
    <div className="login-page">
      <section className="card login-card awaiting-card">
        <span className="awaiting-icon is-declined" aria-hidden="true">
          <CloseIcon size={30} />
        </span>
        <h1>Not on the team list</h1>
        <p className="muted">
          This email isn&apos;t on the ONE99 team list, so it can&apos;t open the website. Please ask the admin to add you.
        </p>
        {viewer?.email && (
          <p className="awaiting-email">
            Signed in as <strong dir="ltr">{viewer.email}</strong>
          </p>
        )}
        <SignOutButton />
      </section>
    </div>
  );
}
