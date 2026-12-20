import { useState } from 'react';
import type { TripState } from '../types';
import { fmt, pct } from '../lib/time';
import { countdown } from '../lib/useSimNow';
import { RULE_TEXT } from '../sim/rules';
import { Card, LevelIcon } from './ui';

export function AlertCard({ s, now }: { s: TripState; now: number }) {
  const last = [...s.alerts].reverse().find((a) => a.type === 'ALERT');
  if (!s.alertActive || !last) return null;
  const n = s.nextTrain;
  return (
    <section aria-labelledby="alert-h" className="rounded-xl border-2 border-risk bg-risk-bg p-4 text-risk sm:p-5">
      <div className="flex items-start gap-3">
        <LevelIcon level="red" className="mt-1 size-8 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 id="alert-h" className="text-2xl font-semibold leading-tight sm:text-3xl">
            Connection at risk ({pct(s.pMiss)}%)
          </h2>
          <p className="mt-1 text-lg text-ink sm:text-xl">
            {n ? (
              <>
                Take the <strong>{fmt(n.dep)}</strong> to {n.to} ({n.trainNo} {n.name}).
              </>
            ) : (
              s.live ? 'We found no later direct train.' : 'No later train in the sample timetable today.'
            )}{' '}
            Decide by <strong className="tnum">{fmt(s.decideBy)}</strong>.
          </p>
          <p className="mt-1 text-sm text-ink/70">
            Sent {fmt(last.at)}: “{last.message}”
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-xs font-medium uppercase tracking-wide">Decide in</div>
          <div className="tnum font-serif text-5xl leading-none" aria-live="off">
            {countdown(s.decideBy, now)}
          </div>
          {!s.live && <div className="text-xs text-ink/60">sim time</div>}
        </div>
      </div>
    </section>
  );
}

export function Freshness({ s }: { s: TripState }) {
  if (s.arrived)
    return (
      <p className="flex items-center gap-2 text-sm text-muted">
        <span className="inline-block size-2 rounded-full bg-ok" aria-hidden="true" /> Train {s.trip.leg1.trainNo} has arrived.
      </p>
    );
  const age = s.lastUpdateAt == null ? null : s.updateAgeMin;
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm ${s.stale ? 'bg-watch-bg text-watch' : 'bg-soft text-muted'}`}
      role="status"
    >
      <span className="font-medium">
        {age == null ? 'No update yet' : age === 0 ? 'Updated just now' : `Last update ${age} min ago`}
        {s.feedSilent ? ' · feed silent' : ''}
      </span>
      {s.stale ? (
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
            <path d="M2 10h3M15 10h3M6 6l-3 4 3 4M14 6l3 4-3 4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
          </svg>
          Uncertainty growing: arrival ±{Math.round(s.sigmaMin)} min
        </span>
      ) : (
        <span>Arrival ±{Math.round(s.sigmaMin)} min</span>
      )}
    </div>
  );
}

export function RescuePlan({ s, now }: { s: TripState; now: number }) {
  return (
    <Card title="Rescue plan" aside={<span className="text-xs text-muted">{s.live ? 'real timetable' : 'sample timetable'}</span>}>
      {s.backups.length === 0 ? (
        <p className="text-muted">{s.live ? `We found no later direct trains to ${s.trip.leg2.to} in the next 12 hours.` : `No later trains to ${s.trip.leg2.to} in the sample timetable.`} Ask at the enquiry counter.</p>
      ) : (
        <ol className="space-y-2">
          {s.backups.map((b, i) => {
            const best = s.nextTrain?.trainNo === b.trainNo;
            const gone = now > b.decideBy;
            const tight = b.pCatch < 0.5;
            return (
              <li key={b.trainNo} className={`rounded-lg border p-3 ${best ? 'border-ink bg-paper' : 'border-line'} ${gone ? 'opacity-50' : ''}`}>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm font-medium text-muted">{i + 1}.</span>
                  <span className="tnum text-xl font-semibold">{fmt(b.dep)}</span>
                  <span className="min-w-0 flex-1">
                    {b.trainNo} {b.name}
                  </span>
                  {best && <span className="rounded bg-ink px-2 py-0.5 text-xs font-semibold text-paper">Best plan B</span>}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                  <span>
                    arrives {b.to} <span className="tnum text-ink">{fmt(b.arr)}</span>
                  </span>
                  {b.reliability != null && <span>on time {Math.round(b.reliability * 100)}% of days</span>}
                  <span className={tight ? 'font-medium text-risk' : ''}>{tight ? 'probably too tight' : `${pct(b.pCatch)}% catchable`}</span>
                  <span>
                    decide by <span className="tnum text-ink">{fmt(b.decideBy)}</span>{' '}
                    <span className="tnum">({gone ? 'passed' : countdown(b.decideBy, now)})</span>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

export function WhyPanel({ s }: { s: TripState }) {
  const w = s.why;
  const rows: [string, string][] = [
    ['Reported delay', w.delayMin == null ? 'no report yet' : `${w.delayMin} min${Math.round(w.modelDelayMin) !== w.delayMin ? ` (model uses ${Math.round(w.modelDelayMin)})` : ''}`],
    ['Last update', s.arrived ? 'train has arrived' : w.delayMin == null ? 'none yet' : `${w.updateAgeMin} min ago`],
    ['Expected arrival', `${fmt(w.expectedArr)} ± ${Math.max(1, Math.round(w.sigmaMin))} min`],
    ['Platform change', `${w.transfer.min}–${w.transfer.max} min, usually ${w.transfer.typical}`],
    ['Connection leaves', fmt(w.expectedDep2)],
    ['Slack', `${Math.round(w.slackMin)} min`],
    ['Chance of missing', `${pct(w.pMiss)}%`],
    ['Alert line now', `${pct(w.alertLine)}%`],
    ['Rule', w.rule ? RULE_TEXT[w.rule] : 'none yet'],
  ];
  return (
    <details className="group rounded-xl border border-line bg-card" open={s.alertActive}>
      <summary className="cursor-pointer list-none rounded-xl p-4 font-serif text-2xl marker:hidden sm:p-5">
        <span className="mr-2 inline-block transition-transform group-open:rotate-90" aria-hidden="true">
          ›
        </span>
        Why {s.alertActive ? 'this alert' : 'this reading'}?
      </summary>
      <div className="px-4 pb-4 sm:px-5 sm:pb-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm sm:text-base">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="tnum font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted">
          {w.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    </details>
  );
}

const TAG: Record<string, string> = {
  ALERT: 'bg-risk text-paper',
  RETRACT: 'bg-ok text-paper',
  HOLD: 'bg-soft text-muted',
  STALE: 'bg-watch-bg text-watch',
  REPORT: 'bg-soft text-ink',
  INFO: 'bg-soft text-info',
};
const TAG_TEXT: Record<string, string> = { ALERT: 'Alert', RETRACT: 'Safe again', HOLD: 'Held', STALE: 'Stale', REPORT: 'Report', INFO: 'Info' };

export function AlertHistory({ s }: { s: TripState }) {
  const [all, setAll] = useState(false);
  const items = all ? s.log : s.log.filter((l) => l.type === 'ALERT' || l.type === 'RETRACT');
  const list = [...items].reverse();
  return (
    <Card
      title="Alert history"
      aside={
        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
          <input type="checkbox" className="size-4 accent-ink" checked={all} onChange={(e) => setAll(e.target.checked)} />
          Show every decision
        </label>
      }
    >
      {list.length === 0 ? (
        <p className="text-muted">
          No messages sent{s.alerts.length === 0 && s.log.some((l) => l.type === 'HOLD') ? '. Some readings were held back: tick “Show every decision” to see why.' : ' yet.'}
        </p>
      ) : (
        <ol className="max-h-96 space-y-2 overflow-y-auto pr-1">
          {list.map((l, i) => (
            <li key={`${l.at}-${i}`} className="flex gap-3 text-sm">
              <span className="tnum w-11 shrink-0 pt-0.5 text-muted">{fmt(l.at)}</span>
              <span className={`h-fit shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold ${TAG[l.type]}`}>{TAG_TEXT[l.type]}</span>
              <span className={l.type === 'ALERT' || l.type === 'RETRACT' ? 'font-medium' : 'text-muted'}>{l.message}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
