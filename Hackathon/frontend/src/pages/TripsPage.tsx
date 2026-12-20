import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { clearRecentTrips, loadRecentTrips, removeRecentTrip, type RecentTripEntry } from '../lib/recentTrips';
import { fmt } from '../lib/time';
import { btn, Card } from '../components/ui';

export function TripsPage() {
  const [trips, setTrips] = useState<RecentTripEntry[]>(() => loadRecentTrips());

  useEffect(() => {
    document.title = 'Recent trips · Fog Mode';
  }, []);

  const onRemove = (id: string) => setTrips(removeRecentTrip(id));
  const onClear = () => {
    clearRecentTrips();
    setTrips([]);
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 pt-4">
        <div>
          <h1 className="font-serif text-5xl leading-none">Recent trips</h1>
          <p className="mt-3 max-w-xl text-base text-muted">
            Quick links back to trips created in this browser so you never lose a trip URL.
          </p>
        </div>
        <div className="flex gap-2">
          {trips.length > 0 && (
            <button type="button" className={btn.secondary} onClick={onClear}>
              Clear history
            </button>
          )}
          <Link to="/" className={btn.primary}>
            Watch a new trip
          </Link>
        </div>
      </div>

      {trips.length === 0 ? (
        <Card title="No saved trips yet">
          <p className="text-muted">
            Whenever you click <strong>Watch my trip</strong> or <strong>Demo mode</strong>, its link is saved here automatically.
          </p>
          <Link to="/" className={`${btn.secondary} mt-4`}>
            Set up your first trip
          </Link>
        </Card>
      ) : (
        <div className="space-y-3">
          {trips.map((t) => (
            <Card key={t.tripId} className="flex flex-wrap items-center justify-between gap-4 transition-colors hover:border-ink/40">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/trip/${t.tripId}`} className="font-serif text-2xl leading-tight hover:underline">
                    {t.leg1From} → {t.stationName} → {t.leg2To}
                  </Link>
                  <span className="rounded-full border border-line bg-soft px-2.5 py-0.5 text-xs font-medium text-muted">
                    {t.mode}
                  </span>
                </div>
                <p className="text-sm text-muted tnum">
                  Train <strong className="text-ink">{t.leg1Train}</strong> (arr {fmt(t.leg1Arr)}) → Train{' '}
                  <strong className="text-ink">{t.leg2Train}</strong> (dep {fmt(t.leg2Dep)}) ·{' '}
                  <span className="font-mono text-xs">{t.tripId}</span> · {new Date(t.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link to={`/trip/${t.tripId}`} className={btn.secondary}>
                  Open trip →
                </Link>
                <button type="button" className={btn.chip} onClick={() => onRemove(t.tripId)} aria-label={`Remove ${t.tripId}`}>
                  Remove
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
