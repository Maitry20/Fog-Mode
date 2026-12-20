import { Link, NavLink } from 'react-router';
import { useApi } from '../lib/api';

export function Header() {
  const { api, envMode, offline, setOffline } = useApi();
  const nav = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-1.5 text-sm transition-colors ${
      isActive ? 'border border-line bg-card font-semibold text-ink shadow-2xs' : 'border border-transparent text-muted hover:bg-soft/60 hover:text-ink'
    }`;

  const isLive = api.mode === 'live' && !offline;

  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 pr-2 font-serif text-3xl leading-none tracking-tight text-ink">
          <svg viewBox="0 0 28 28" className="size-6 shrink-0" aria-hidden="true">
            <circle cx="7" cy="14" r="4.5" fill="var(--color-ink)" />
            <path d="M11.5 14h5" stroke="var(--color-muted)" strokeWidth="2" strokeDasharray="2 2" strokeLinecap="round" />
            <circle cx="21" cy="14" r="4.5" fill="var(--color-watch-mark)" />
          </svg>
          <span>Fog Mode</span>
        </Link>
        <nav aria-label="Main" className="flex flex-wrap items-center gap-1">
          <NavLink to="/" end className={nav}>
            Watch a trip
          </NavLink>
          <NavLink to="/trips" className={nav}>
            Recent trips
          </NavLink>
          <NavLink to="/stations" className={nav}>
            Stations
          </NavLink>
          <NavLink to="/backtest" className={nav}>
            Backtest
          </NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          {offline && (
            <button type="button" onClick={() => setOffline(false)} className="text-sm font-medium text-info underline underline-offset-2">
              Back to live server
            </button>
          )}
          <span
            className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted shadow-2xs"
            title={api.mode === 'mock' ? 'Running entirely in this browser on the shared engine' : 'Talking to the Fog Mode backend'}
          >
            <span
              className={`size-2 rounded-full ${isLive ? 'bg-ok motion-safe:animate-pulse' : 'bg-muted/60'}`}
              aria-hidden="true"
            />
            {isLive ? 'Server connected' : 'Simulated feed'}{api.mode === 'mock' ? ' · local' : ''}
            {envMode === 'live' && offline ? ' (offline demo)' : ''}
          </span>
        </div>
      </div>
    </header>
  );
}
