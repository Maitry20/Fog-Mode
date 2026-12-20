import { useEffect, useState } from 'react';
import type { BacktestResult, BacktestRow } from '../types';
import { useApi } from '../lib/api';
import { ApiRequestError } from '../api/client';
import { Banner, btn, Card, Skeleton } from '../components/ui';

interface Metric {
  key: keyof BacktestRow;
  label: string;
  better: 'lower' | 'higher';
  fmt: (v: number) => string;
  hint: string;
}

const METRICS: Metric[] = [
  { key: 'falseAlarmRate', label: 'False alarms', better: 'lower', fmt: (v) => `${(v * 100).toFixed(1)}%`, hint: 'Made the connection, but got an alert anyway.' },
  { key: 'missedConnectionRate', label: 'Missed connections without warning', better: 'lower', fmt: (v) => `${(v * 100).toFixed(1)}%`, hint: 'Missed it, with no alert at least the lead time before arriving.' },
  { key: 'alertsPerJourney', label: 'Messages per journey', better: 'lower', fmt: (v) => v.toFixed(2), hint: 'Every alert, update and retraction counts.' },
  { key: 'mixedSignalsPerJourney', label: 'Mixed signals per journey', better: 'lower', fmt: (v) => v.toFixed(2), hint: 'Times the advice flipped between “at risk” and “safe”.' },
  { key: 'avgLeadMin', label: 'Average warning time', better: 'higher', fmt: (v) => `${Math.round(v)} min`, hint: 'Minutes of warning before arriving, on journeys that missed and were warned.' },
];

export function BacktestPage() {
  const { api } = useApi();
  const [b, setB] = useState<BacktestResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    document.title = 'Fog Mode: backtest';
    let alive = true;
    setErr(null);
    // Let the skeleton paint before the mock runs 1,000 journeys on the main thread.
    const t = setTimeout(() => {
      api
        .getBacktest()
        .then((r) => alive && setB(r))
        .catch((e) => alive && setErr(e instanceof ApiRequestError ? e.message : 'Could not load the backtest.'));
    }, 30);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [api, attempt]);

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="pt-4 font-serif text-5xl leading-none">Backtest</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        A naive rule (“alert whenever the delay is bigger than the slack”) against Fog Mode, on the same journeys.
      </p>
      <p className="mt-2 text-sm font-medium">1,000 simulated journeys, seeded and reproducible. This is a simulation, not real train data.</p>

      {err && (
        <Banner>
          <span>{err}</span>
          <button type="button" className={btn.secondary} onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </Banner>
      )}

      {!b ? (
        !err && (
          <div className="mt-6 space-y-4" aria-busy="true" aria-label="Running the backtest">
            <Skeleton className="h-56" />
            <Skeleton className="h-72" />
          </div>
        )
      ) : (
        <Result b={b} />
      )}
    </div>
  );
}

function Result({ b }: { b: BacktestResult }) {
  const [naive, fog] = b.rows;
  return (
    <div className="mt-6 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          {
            label: 'False alarms',
            naive: `${(naive.falseAlarmRate * 100).toFixed(1)}%`,
            fog: `${(fog.falseAlarmRate * 100).toFixed(1)}%`,
          },
          {
            label: 'Unwarned misses',
            naive: `${(naive.missedConnectionRate * 100).toFixed(1)}%`,
            fog: `${(fog.missedConnectionRate * 100).toFixed(1)}%`,
          },
          {
            label: 'Mixed signals / trip',
            naive: naive.mixedSignalsPerJourney.toFixed(2),
            fog: fog.mixedSignalsPerJourney.toFixed(2),
          },
        ].map((k) => (
          <Card key={k.label} className="p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-muted">{k.label}</div>
            <div className="mt-1.5 flex items-baseline gap-2.5 tnum">
              <span className="font-serif text-4xl leading-none text-ink">{k.fog}</span>
              <span className="text-xs text-muted">vs {k.naive} naive</span>
            </div>
          </Card>
        ))}
      </div>

      <Card title="Side by side">
        <div className="space-y-5">
          {METRICS.map((m) => {
            const nv = (naive[m.key] as number | null) ?? 0;
            const fv = (fog[m.key] as number | null) ?? 0;
            const max = Math.max(nv, fv) || 1;
            const fogWins = m.better === 'lower' ? fv < nv : fv > nv;
            const tie = Math.abs(fv - nv) / max < 0.03;
            return (
              <figure key={m.key}>
                <figcaption className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {m.label} <span className="text-sm font-normal text-muted">({m.better} is better)</span>
                  </span>
                  <span className={`text-sm font-medium ${tie ? 'text-muted' : fogWins ? 'text-ok' : 'text-risk'}`}>
                    {tie ? 'about the same' : fogWins ? 'Fog Mode better' : 'naive better'}
                  </span>
                </figcaption>
                {[
                  ['Naive', nv, 'bg-muted/50'],
                  ['Fog Mode', fv, 'bg-ink'],
                ].map(([name, v, c]) => (
                  <div key={name as string} className="mb-1 grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2 text-sm">
                    <span className="text-muted">{name}</span>
                    <div className="h-4 rounded bg-soft">
                      <div className={`h-4 rounded ${c}`} style={{ width: `${((v as number) / max) * 100}%` }} />
                    </div>
                    <span className="tnum text-right font-medium">{m.fmt(v as number)}</span>
                  </div>
                ))}
                <p className="text-xs text-muted">{m.hint}</p>
              </figure>
            );
          })}
        </div>
      </Card>

      <Card title="The numbers">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Backtest results, naive rule versus Fog Mode</caption>
            <thead>
              <tr className="border-b border-ink">
                <th scope="col" className="py-2 pr-4 font-medium text-muted">
                  Metric
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium text-muted">
                  Naive
                </th>
                <th scope="col" className="py-2 text-right font-medium text-muted">
                  Fog Mode
                </th>
              </tr>
            </thead>
            <tbody>
              {METRICS.map((m) => (
                <tr key={m.key} className="border-b border-line">
                  <th scope="row" className="py-2 pr-4 font-normal">
                    {m.label}
                  </th>
                  <td className="tnum py-2 pr-4 text-right">{naive[m.key] == null ? '—' : m.fmt(naive[m.key] as number)}</td>
                  <td className="tnum py-2 text-right font-semibold">{fog[m.key] == null ? '—' : m.fmt(fog[m.key] as number)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted">
          {b.journeys.toLocaleString()} journeys, seed {b.seed} (not used for tuning). {Math.round(b.missRate * 100)}% of them missed the connection;{' '}
          {Math.round(b.fogShare * 100)}% were fog-season days with patchier updates. Lead time {b.leadTimeMin} min.
        </p>
      </Card>
    </div>
  );
}
