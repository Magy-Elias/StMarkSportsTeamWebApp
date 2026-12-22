// The team's loader: the logo bounces like a ball, squashing as it lands,
// spinning, with its shadow and a ripple on the floor. Used while a page loads
// (components/NavigationProvider.tsx, app/loading.tsx).
export default function LogoLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="logo-loader" role="status" aria-live="polite">
      <div className="logo-loader-stage" aria-hidden="true">
        <span className="logo-loader-ripple" />
        <span className="logo-loader-shadow" />
        <span className="logo-loader-ball">
          <img src="/logo.svg" alt="" className="logo-loader-logo" />
        </span>
      </div>
      <p className="logo-loader-text">
        {label}
        <span className="logo-loader-dots" aria-hidden="true">
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </span>
      </p>
    </div>
  );
}
