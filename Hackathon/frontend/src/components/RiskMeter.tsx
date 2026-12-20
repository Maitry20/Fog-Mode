import type { TripState } from '../types';
import { fmt, pct } from '../lib/time';
import { TH } from '../sim/model';
import { Card, LEVEL, LevelIcon } from './ui';

/** One plain sentence about where things stand. */
export function headline(s: TripState): string {
  const slack = Math.round(s.slackMin);
  const n = s.trip.leg2;
  if (s.live && s.outcome) return `Train ${n.trainNo} left at about ${fmt(s.outcome.dep2)}.${s.outcome.made ? '' : ` You probably didn't have time to change.${s.nextTrain ? ` Next: the ${fmt(s.nextTrain.dep)}.` : ''}`}`;
  if (s.outcome) return s.outcome.made ? `You made the ${fmt(s.outcome.dep2)}.` : `The ${fmt(s.outcome.dep2)} has left.${s.nextTrain ? ` Head for the ${fmt(s.nextTrain.dep)}.` : ''}`;
  if (s.arrived) return slack >= 0 ? `You're at ${s.trip.leg1.to}. About ${slack} min to reach train ${n.trainNo}.` : `You're at ${s.trip.leg1.to}. Train ${n.trainNo} is very tight.`;
  if (s.level === 'red')
    return s.nextTrain ? `Your connection is at risk. Plan B: the ${fmt(s.nextTrain.dep)} to ${s.nextTrain.to}.` : 'Your connection is at risk.';
  if (s.stale) return `No update for ${s.updateAgeMin} min, so we're being more cautious. ${slack > 0 ? `About ${slack} min of slack.` : 'Slack is gone.'}`;
  if (s.level === 'amber') return slack > 0 ? `Slack is down to about ${slack} min. We're watching closely, no action needed yet.` : `It's tight. We'll alert you if it needs action.`;
  return `You have about ${slack} minute${slack === 1 ? '' : 's'} of slack. We'll tell you if that changes.`;
}

export function RiskMeter({ s }: { s: TripState }) {
  const l = LEVEL[s.level];
  const p = pct(s.pMiss);
  const line = pct(s.alertLine);
  const watch = pct(TH.watch);
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className={`flex items-center gap-3 ${l.fg}`}>
          <LevelIcon level={s.level} className="size-12 sm:size-14" />
          <div>
            <div className="text-2xl font-semibold leading-tight sm:text-3xl">{l.long}</div>
            <div className="text-sm text-muted">Risk of missing the connection</div>
          </div>
        </div>
        <div className="ml-auto text-right">
          <div className={`tnum font-serif text-7xl leading-none sm:text-8xl ${l.fg}`}>
            {p}
            <span className="text-4xl sm:text-5xl">%</span>
          </div>
        </div>
      </div>

      <div className="mt-5" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} aria-valuetext={`${p}% risk, ${l.word}`} aria-label="Risk of missing the connection">
        <div className="relative h-5 overflow-hidden rounded-full border border-line">
          <div className="absolute inset-y-0 left-0 bg-ok-bg" style={{ width: `${watch}%` }} />
          <div className="absolute inset-y-0 bg-watch-bg" style={{ left: `${watch}%`, width: `${line - watch}%` }} />
          <div className="absolute inset-y-0 right-0 bg-risk-bg" style={{ left: `${line}%` }} />
          <div className={`absolute inset-y-0 left-0 ${l.mark} opacity-80 transition-[width] duration-500`} style={{ width: `${p}%` }} />
        </div>
        <div className="relative mt-1 h-5 text-xs text-muted">
          {line - watch >= 22 && (
            <span className="absolute -translate-x-1/2" style={{ left: `${watch}%` }}>
              {watch}% watch
            </span>
          )}
          <span className="absolute -translate-x-1/2 whitespace-nowrap font-medium text-risk" style={{ left: `${Math.min(line, 88)}%` }}>
            ▲ alert line {line}%
          </span>
        </div>
      </div>

      <p className="mt-3 text-xl leading-snug sm:text-2xl">{headline(s)}</p>
      <Sparkline s={s} />
    </Card>
  );
}

function Sparkline({ s }: { s: TripState }) {
  const h = s.riskHistory;
  if (h.length < 2) return null;
  const W = 600;
  const H = 70;
  const t0 = s.startClock;
  const t1 = Math.max(s.clock, t0 + 30);
  const x = (t: number) => ((t - t0) / (t1 - t0)) * W;
  const y = (p: number) => H - p * H;
  const path = h.map((d, i) => `${i ? 'L' : 'M'}${x(d.t).toFixed(1)},${y(d.p).toFixed(1)}`).join('');
  const linePath = h.map((d, i) => `${i ? 'L' : 'M'}${x(d.t).toFixed(1)},${y(d.line).toFixed(1)}`).join('');
  return (
    <figure className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full" preserveAspectRatio="none" role="img" aria-label="Risk over time with the alert line">
        <path d={linePath} stroke="var(--color-risk)" strokeWidth="1.5" strokeDasharray="5 4" fill="none" vectorEffect="non-scaling-stroke" />
        <path d={path} stroke="var(--color-ink)" strokeWidth="2.2" fill="none" vectorEffect="non-scaling-stroke" />
        {s.alerts.map((a) => (
          <circle key={a.key} cx={x(a.at)} cy={y(a.pMiss)} r="4" fill={a.type === 'RETRACT' ? 'var(--color-ok)' : 'var(--color-risk)'} />
        ))}
      </svg>
      <figcaption className="flex justify-between text-xs text-muted">
        <span className="tnum">{fmt(t0)}</span>
        <span className="hidden px-2 text-center sm:inline">risk (solid) vs alert line (dashed); dots are messages sent</span>
        <span className="tnum">{fmt(s.clock)}</span>
      </figcaption>
    </figure>
  );
}
