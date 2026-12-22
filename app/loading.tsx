import LogoLoader from '@/components/LogoLoader';

// Shown right away when a page is opened from the menu or a link, while the
// page loads its data on the server (otherwise the old page stays on screen
// with no sign that anything is happening). The menu stays as it is.
export default function Loading() {
  return (
    <section className="page page-loading" aria-busy="true">
      <LogoLoader />
    </section>
  );
}
