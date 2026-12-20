import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { Station } from '../types';
import { useApi } from '../lib/api';
import { STATIONS, trainsInto } from '../sim/data';
import { btn, Card } from '../components/ui';

type FilterKind = 'all' | 'sample' | 'junction';
const PAGE_SIZE = 100;

export function StationsPage() {
  const { api } = useApi();
  const [stations, setStations] = useState<Station[]>(STATIONS);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    document.title = 'Stations · Fog Mode';
    let alive = true;
    api
      .getStations()
      .then((list) => alive && setStations(list))
      .catch(() => alive && setStations(STATIONS));
    return () => {
      alive = false;
    };
  }, [api]);

  const sampleIds = useMemo(() => new Set(['KOTA', 'RTM', 'BRC', 'MTJ', 'NAD', 'SWM']), []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stations.filter((s) => {
      if (filter === 'sample' && !sampleIds.has(s.id)) return false;
      if (filter === 'junction' && !/junction|jn|terminus|central|terminal/i.test(s.name)) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q) || s.note.toLowerCase().includes(q);
    });
  }, [stations, query, filter, sampleIds]);

  const visible = matches.slice(0, limit);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 pt-4">
        <div>
          <h1 className="font-serif text-5xl leading-none">Indian railway stations</h1>
          <p className="mt-3 max-w-2xl text-base text-muted">
            Search all {stations.length.toLocaleString()} stations and their platform-change transfer ranges. Click any station to start watching a trip there.
          </p>
        </div>
        <Link to="/" className={btn.secondary}>
          Back to setup
        </Link>
      </div>

      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-60 flex-1">
            <label htmlFor="directory-search" className="mb-1 block text-sm font-medium text-muted">
              Search by station name, code, state, or railway zone
            </label>
            <input
              id="directory-search"
              type="search"
              className="w-full rounded-lg border border-line bg-card px-3 py-2.5 text-base outline-none focus:border-ink"
              placeholder="e.g. New Delhi, NDLS, Maharashtra, Kota, HWH…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(PAGE_SIZE);
              }}
            />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Station filter">
            {(
              [
                ['all', `All (${stations.length.toLocaleString()})`],
                ['sample', 'Sample timetable (6)'],
                ['junction', 'Major junctions'],
              ] as const
            ).map(([k, labelText]) => (
              <button
                key={k}
                type="button"
                className={btn.chip}
                aria-pressed={filter === k}
                onClick={() => {
                  setFilter(k);
                  setLimit(PAGE_SIZE);
                }}
              >
                {labelText}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-sm text-muted">
          Showing {visible.length.toLocaleString()} of {matches.length.toLocaleString()} matching stations.
        </p>
      </Card>

      {visible.length === 0 ? (
        <Card>
          <p className="text-muted">No stations matched "{query}".</p>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-line bg-soft/60 text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Station</th>
                  <th className="px-4 py-3">State / Zone / Note</th>
                  <th className="px-4 py-3">Platform change</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((s) => {
                  const hasSampleTrains = trainsInto(s.name).length > 0;
                  return (
                    <tr key={s.id} className="transition-colors hover:bg-soft/35">
                      <td className="px-4 py-3">
                        <span className="rounded bg-soft px-2 py-0.5 font-mono text-xs font-semibold text-ink">{s.id}</span>
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">
                        {s.name}
                        {hasSampleTrains && (
                          <span className="ml-2 rounded-full bg-ok-bg px-2 py-0.5 text-xs font-medium text-ok">Sample trains</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted">{s.note}</td>
                      <td className="px-4 py-3 tnum">
                        <span className="font-semibold text-ink">
                          {s.platformChange.min}–{s.platformChange.max} min
                        </span>{' '}
                        <span className="text-muted">(typ. {s.platformChange.typical})</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link to={`/?station=${encodeURIComponent(s.id)}`} className="font-medium text-info hover:underline">
                          Watch trip →
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visible.length < matches.length && (
            <div className="border-t border-line bg-soft/30 p-3 text-center">
              <button type="button" className={btn.secondary} onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                Show 100 more ({(matches.length - visible.length).toLocaleString()} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
