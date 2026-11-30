// Shown right away when a page is opened from the menu or a link, while the
// page loads its data on the server (otherwise the old page stays on screen
// with no sign that anything is happening). The menu stays as it is.
export default function Loading() {
  return (
    <section className="page page-wide page-loading" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-line" />
      <div className="skeleton-cards">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton skeleton-card" />
        ))}
      </div>
    </section>
  );
}
