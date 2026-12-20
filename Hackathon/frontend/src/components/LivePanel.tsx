import type { TripState } from '../types';
import { fmt } from '../lib/time';
import { Card } from './ui';

/** Takes the place of the demo controls when a trip follows real trains. */
export function LivePanel({ s }: { s: TripState }) {
  const live = s.live!;
  const row = (no: string, name: string | undefined, delay: number | null, arrived = false) => (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="min-w-0">
        <span className="tnum font-semibold">{no}</span> <span className="text-muted">{name}</span>
      </dt>
      <dd className={`shrink-0 font-medium ${delay == null ? 'text-muted' : delay > 0 ? 'text-watch' : 'text-ok'}`}>
        {arrived ? 'Arrived' : delay == null ? 'No live report' : delay > 0 ? `${delay} min late` : 'On time'}
      </dd>
    </div>
  );
  return (
    <Card title="Your trains now" aside={<span className="text-xs text-muted">RailRadar</span>}>
      <dl className="divide-y divide-line">
        {row(s.trip.leg1.trainNo, s.trip.leg1.name, s.delayMin, s.arrived)}
        {row(s.trip.leg2.trainNo, s.trip.leg2.name, s.leg2DelayMin)}
      </dl>
      {live.note && <p className="mt-3 rounded-lg bg-watch-bg px-3 py-2 text-sm text-watch">{live.note}</p>}
      <p className="mt-3 text-sm text-muted">
        Last checked <span className="tnum">{fmt(live.checkedAt)}</span>. Not an official Indian Railways source, so confirm at the station.
      </p>
    </Card>
  );
}
