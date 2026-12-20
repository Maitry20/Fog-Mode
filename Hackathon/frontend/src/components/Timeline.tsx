import { useEffect, useRef, useState } from 'react';
import type { TripState } from '../types';
import { fmt } from '../lib/time';
import { Card } from './ui';

/** Both legs around the interchange: arrival with its uncertainty, the platform change, slack, and now. */
export function Timeline({ s, now }: { s: TripState; now: number }) {
  // Draw at the real pixel width so text stays readable from a phone to a projector.
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(300, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { trip } = s;
  const arr = s.expectedArr;
  const dep2 = s.expectedDep2;
  const t0 = Math.min(s.startClock, now);
  const t1 = Math.max(dep2, arr + s.transfer.max, s.nextTrain?.dep ?? 0) + 8;
  const W = width;
  const X0 = 20;
  const X1 = W - 20;
  const x = (t: number) => X0 + ((t - t0) / (t1 - t0)) * (X1 - X0);
  const sig = s.arrived ? 0 : Math.max(0.5, s.sigmaMin);
  const ready = arr + s.transfer.typical;
  const slackPos = s.slackMin >= 0;

  // Gaussian band for arrival uncertainty.
  const band: string[] = [];
  if (sig > 0) {
    for (let k = -3; k <= 3; k += 0.25) {
      const t = arr + k * sig;
      band.push(`${x(t).toFixed(1)},${(70 - 26 * Math.exp(-(k * k) / 2)).toFixed(1)}`);
    }
  }

  const narrow = W < 520;
  const fs = narrow ? 13 : 15; // body label size
  const fb = narrow ? 14 : 17; // bold label size
  // Keep a label of roughly `w` px fully inside the drawing.
  const inside = (cx: number, w: number) => Math.min(Math.max(cx, X0 + w / 2), X1 - w / 2);
  const halo = { paintOrder: 'stroke' as const, stroke: 'var(--color-card)', strokeWidth: 5, strokeLinejoin: 'round' as const };
  const arrText = `${s.arrived ? 'arrived' : 'expected'} ${fmt(arr)}${s.delayMin ? ` (+${s.delayMin})` : ''}`;
  const slackText = slackPos ? `${Math.round(s.slackMin)} min slack` : `${Math.round(-s.slackMin)} min short`;
  const L = 74; // leg baseline

  return (
    <Card title="Your journey" aside={<span className="tnum text-sm text-muted">{s.live ? 'time now' : 'sim clock'} {fmt(s.clock)}</span>}>
      <div ref={box}>
        <svg
          viewBox={`0 0 ${W} 206`}
          width={W}
          height={206}
          className="block max-w-full"
          role="img"
          aria-label={`Train ${trip.leg1.trainNo} ${s.arrived ? 'arrived' : 'expected'} at ${trip.leg1.to} ${fmt(arr)}, connecting train ${trip.leg2.trainNo} leaves ${fmt(dep2)}, ${slackText}.`}
        >
          <defs>
            <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill="var(--color-soft)" />
              <line x1="0" y1="0" x2="0" y2="7" stroke="var(--color-line)" strokeWidth="3" />
            </pattern>
          </defs>

          {/* Now (drawn first so labels sit on top) */}
          {now <= t1 && <line x1={x(now)} y1="24" x2={x(now)} y2="186" stroke="var(--color-ink)" strokeWidth="1.5" opacity="0.6" />}

          {/* Leg 1 */}
          <text x={X0} y="16" fontSize={fs} fill="var(--color-muted)" {...halo}>
            {trip.leg1.trainNo} from {trip.leg1.from}
          </text>
          <line x1={X0} y1={L} x2={x(arr)} y2={L} stroke="var(--color-ink)" strokeWidth="6" strokeLinecap="round" />
          {sig > 0 && <polygon points={`${band.join(' ')} ${x(arr + 3 * sig)},${L} ${x(arr - 3 * sig)},${L}`} fill="var(--color-watch-mark)" opacity="0.28" />}
          <line x1={x(trip.leg1.schedArr)} y1={L - 12} x2={x(trip.leg1.schedArr)} y2={L + 12} stroke="var(--color-muted)" strokeDasharray="3 3" />
          <text x={inside(x(trip.leg1.schedArr), 80)} y={L + 26} fontSize={fs - 1} textAnchor="middle" fill="var(--color-muted)" {...halo}>
            due {fmt(trip.leg1.schedArr)}
          </text>
          <circle cx={x(arr)} cy={L} r="8" fill="var(--color-ink)" />
          <text x={inside(x(arr), arrText.length * fb * 0.56)} y="42" fontSize={fb} fontWeight="600" textAnchor="middle" fill="var(--color-ink)" {...halo}>
            {arrText}
          </text>

          {/* Leg 2 */}
          <line x1={x(dep2)} y1={L} x2={X1} y2={L} stroke="var(--color-info)" strokeWidth="6" strokeLinecap="round" />
          <circle cx={x(dep2)} cy={L} r="8" fill="var(--color-info)" />
          <text x={X1} y={L + 26} fontSize={fs} textAnchor="end" fill="var(--color-info)" {...halo}>
            {trip.leg2.trainNo} leaves {fmt(dep2)}
            {s.leg2DelayMin ? ` (+${s.leg2DelayMin})` : ''}
          </text>

          {/* Slack */}
          <text
            x={inside((x(ready) + x(dep2)) / 2, slackText.length * fs * 0.6)}
            y="128"
            fontSize={fs + 1}
            fontWeight="600"
            textAnchor="middle"
            fill={slackPos ? 'var(--color-ok)' : 'var(--color-risk)'}
            {...halo}
          >
            {slackText}
          </text>
          {/* Platform change: typical block, min..max whiskers */}
          <rect x={x(arr)} y="138" width={Math.max(2, x(ready) - x(arr))} height="22" fill="url(#hatch)" stroke="var(--color-line)" />
          <rect
            x={Math.min(x(ready), x(dep2))}
            y="138"
            width={Math.max(2, Math.abs(x(dep2) - x(ready)))}
            height="22"
            fill={slackPos ? 'var(--color-ok)' : 'var(--color-risk)'}
            opacity="0.85"
          />
          <line x1={x(arr + s.transfer.min)} y1="149" x2={x(arr + s.transfer.max)} y2="149" stroke="var(--color-ink)" strokeWidth="1.5" />
          <line x1={x(arr + s.transfer.min)} y1="142" x2={x(arr + s.transfer.min)} y2="156" stroke="var(--color-ink)" strokeWidth="1.5" />
          <line x1={x(arr + s.transfer.max)} y1="142" x2={x(arr + s.transfer.max)} y2="156" stroke="var(--color-ink)" strokeWidth="1.5" />
          <text x={inside(x(arr) + 80, 170)} y="178" fontSize={fs - 1} textAnchor="middle" fill="var(--color-muted)" {...halo}>
            platform change {s.transfer.min}–{s.transfer.max} min
          </text>

          {now <= t1 && (
            <g>
              <rect x={inside(x(now), 44) - 22} y="188" width="44" height="18" rx="4" fill="var(--color-ink)" />
              <text x={inside(x(now), 44)} y="201" fontSize="12" fontWeight="600" textAnchor="middle" fill="var(--color-paper)">
                now
              </text>
            </g>
          )}
        </svg>
      </div>
      <p className="mt-1 text-sm text-muted">
        Shaded hump: where the train could really arrive (wider when updates are old). Hatched: typical platform change; bar: slack. Whiskers: fastest to slowest change.
      </p>
    </Card>
  );
}
